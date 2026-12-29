// The deck as one web page that shows it offline: the slides drawn as they are in the app, on reveal.js with the same runtime
// (steps that come in, morphs, backup slides, the overview, the laser, the black screen), and the deck as one page that scrolls with
// its notes under `?view=scroll` when the export is asked to carry them (it does not by default). Nothing is fetched: reveal.js, the styles, the fonts and the pictures are all in the file.

import type { Deck, ExportWarning, Slide } from "@kasten-slides/wasm";
import { createElement } from "react";

import { toEmbedUrl } from "../embed/embed-url.ts";
import type { DeliveredFile, SlidesHost } from "../editor/host.ts";
import notesCss from "../present/notes.css?raw";
import { fxPlanOf, hasFx } from "../present/fx-plan.ts";
import { nothingToShow, planOf } from "../present/plan.ts";
import presentCss from "../present/present.css?raw";
import { REVEAL_CSS } from "../present/reveal-css.ts";
import scrollCss from "../present/scroll.css?raw";
// Formulas are drawn as the markup is made, so KaTeX is loaded with this file.
import "../render/math.ts";
import { engineFor } from "../render/engine.ts";
import { readAnimations } from "./html-animations.ts";
import { pageStyles, readPictures } from "./html-assets.ts";
import { LIVING_CSS, withoutStandIns } from "./html-living.tsx";
import { deckLanguage } from "./deck-language.ts";
import { pagePieces } from "./html-page.ts";
import { pageScript, revealSource } from "./html-runtime.ts";
import { ExportTree } from "./html-tree.tsx";
import { fontsForPage } from "./html-fonts.ts";
import { type ExportJob, drawn, roomFor } from "./job.ts";
import { safePictures } from "./photos.ts";
import type { VoiceHost } from "../voice/voice.ts";
import voiceCss from "./html-voice.css?raw";
import { readVoice } from "./html-sounds.ts";
import { katexStyles } from "./katex-css.ts";

export interface HtmlOptions {
  /** The file's name; from the deck's title when left out. */
  name?: string;
  /** Whether the speaker notes go in the file (for the page that scrolls). Off when left out: a page that is handed on is for an audience. */
  notes?: boolean;
  /** Where the person's voice on each slide is kept: with it the page plays it. */
  voice?: VoiceHost;
  /** Cut the cropped parts of pictures out of them. On when left out; off, whoever has the file can find them in it. */
  cutCropped?: boolean;
  /** For tests: the style sheets to read the renderer's rules and fonts from, instead of the page's. */
  sheets?: ArrayLike<CSSStyleSheet>;
}

export interface HtmlExport {
  file: DeliveredFile;
  /** What could not go in the page exactly, in words for a person. */
  warnings: ExportWarning[];
}

const told = (message: string): ExportWarning => ({ slide: null, element: null, message });

/** A name for the file from the deck's title: no characters a file system refuses. */
function fileName(title: string): string {
  const printable = [...title].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  const clean = printable.replaceAll(/[\\/:*?"<>|]+/g, " ").replaceAll(/\s+/g, " ").trim().replace(/^\.+/, "");
  return `${clean.slice(0, 80).trim() || "Untitled deck"}.html`;
}

/** Whether a deck holds an element of a kind, at any depth. */
function holds(value: unknown, type: string): boolean {
  if (Array.isArray(value)) return value.some((item) => holds(item, type));
  if (value === null || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return record.type === type || Object.values(record).some((inner) => inner !== null && typeof inner === "object" && holds(inner, type));
}

/** What the page does with an embedded web page: the one sentence the preflight says too, so that they cannot disagree. */
export const EMBEDS_LIVE = "Embedded pages are live in the page when it is opened with a network; offline, or where a site will not be shown in a frame, the slide shows their stills.";

/** A YouTube player refuses a page that has no web address of its own, which a file opened from disk has not. */
export const YOUTUBE_FROM_DISK = "A YouTube video plays in the page only when the file is opened from a web address; opened from disk it shows its still, which links to the video.";

/** The web addresses of the embeds of a deck, at any depth. */
function embedAddresses(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(embedAddresses);
  if (value === null || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const own = record.type === "embed" && typeof record.url === "string" && record.url.trim() !== "" ? [record.url] : [];
  return [...own, ...Object.values(record).flatMap((inner) => (inner !== null && typeof inner === "object" ? embedAddresses(inner) : []))];
}

const TOO_LARGE = "The pictures and sounds in this deck are too large for one web page: it would be over 512 MB. Make the largest ones smaller and try again.";

/** The bytes of a picture from the host, by its own reader or from the address it shows it at. */
async function readWith(host: Pick<SlidesHost, "imageUrl" | "readImage">, path: string): Promise<Uint8Array | undefined> {
  if (host.readImage) return host.readImage(path);
  const url = host.imageUrl(path);
  const response = url ? await fetch(url) : null;
  return response?.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
}

/** The deck as a web page. `from` gives the pictures the deck names, and its animations where it has them (without, they are pictures); `job` hears how far it is, and can stop it. */
export async function exportHtml(whole: Deck, from: Pick<SlidesHost, "imageUrl" | "readImage" | "animations">, options: HtmlOptions = {}, job: ExportJob = {}): Promise<HtmlExport> {
  const nothing = nothingToShow(whole);
  if (nothing !== null) throw new Error(nothing);
  const { deck, read, warnings: untold } = await safePictures(whole, (path) => readWith(from, path), options.cutCropped !== false);
  const host = { imageUrl: (path: string) => from.imageUrl(path), readImage: read, ...(from.animations ? { animations: from.animations } : {}) };
  const plan = planOf(deck);
  const warnings: ExportWarning[] = [];
  const weigh = roomFor(TOO_LARGE);
  const { found, missing } = await readPictures(host, deck, job, weigh);
  const animations = await readAnimations(deck, plan.columns.flatMap((column) => column.slides), host, job, weigh);
  const voice = options.voice ? await readVoice(options.voice, deck.id, plan, job, weigh) : null;
  if (voice && voice.quiet > 0) warnings.push(told(`${voice.quiet === 1 ? "One slide has" : `${voice.quiet} slides have`} no recording: the page shows ${voice.quiet === 1 ? "it" : "each"} for five seconds.`));
  for (const path of [...missing, ...(animations?.missing ?? [])]) warnings.push(told(`The picture ${path} could not be read, so its place is grey.`));
  for (const note of animations?.warnings ?? []) warnings.push(told(note));

  // Each picture goes in the page once, however many slides show it.
  const pictures: Blob[] = [];
  const place = new Map<Blob, number>();
  const imageUrl = (path: string, slide: Slide): string | undefined => {
    const data = found.get(path) ?? animations?.still(path, slide);
    if (data === undefined) return undefined;
    let at = place.get(data);
    if (at === undefined) {
      at = pictures.push(data) - 1;
      place.set(data, at);
    }
    return `ks-img:${at}`;
  };

  job.progress?.({ doing: "Drawing the slides", done: 0, total: 0 });
  await engineFor(deck.slides);
  await drawn();
  const { renderToStaticMarkup } = await import("react-dom/server");
  // React hints the browser to fetch the first pictures (a `<link rel="preload">` for each); here they are stand-ins, filled in by the script.
  const markup = renderToStaticMarkup(createElement(ExportTree, { plan, imageUrl, notes: options.notes === true, living: animations?.placed }));
  const slides = (animations ? withoutStandIns(markup) : markup).replaceAll(/<link\b[^>]*\bks-img:[^>]*>/g, "")
    .replaceAll(/\ssrc="ks-img:(\d+)"/g, ' data-ks-img="$1"');

  const { css: slideCss, missing: fonts } = await pageStyles(slides, deck, options.sheets ? { sheets: options.sheets } : {});
  for (const family of fonts) warnings.push(told(`The font ${family} is not one KastenFlow Slides carries, so the page uses another where it is not installed.`));
  // The font files the deck carries, where their licence says they may go in the page.
  const carried = await fontsForPage(deck, host);
  for (const note of carried.notes) warnings.push(told(note));
  const math = slides.includes('class="katex') ? await katexStyles(slides, options.sheets ? { sheets: options.sheets } : {}) : null;
  if (slides.includes('class="katex') && math === null) warnings.push(told("The formulas are set in the reader's own fonts: the font for them could not be read."));
  if (holds(deck.slides, "video")) warnings.push(told("Videos are not put in the page: it shows their stills."));
  if (holds(deck.slides, "embed")) warnings.push(told(EMBEDS_LIVE));
  if (embedAddresses(deck.slides).some((address) => toEmbedUrl(address)?.provider === "youtube")) warnings.push(told(YOUTUBE_FROM_DISK));

  warnings.push(...untold);

  const script = pageScript(await revealSource(), animations?.frames != null);
  job.signal?.throwIfAborted();
  const pieces = pagePieces({
    title: deck.title,
    language: deckLanguage(deck),
    css: [REVEAL_CSS, presentCss, scrollCss, notesCss, slideCss, carried.css, math ?? "", ...(animations?.frames ? [LIVING_CSS] : []), voice ? voiceCss : ""].join("\n"),
    slides,
    script,
    data: {
      title: deck.title,
      size: deck.size,
      effect: deck.present.effect ?? "fade",
      // The deck's kiosk choices: back to the first slide after the last, and moving on by itself after some seconds.
      loop: deck.present.loop === true,
      autoAdvance: deck.present.autoAdvance ?? 0,
      count: plan.count,
      ...(voice ? { voice: voice.slides } : {}),
      slides: plan.columns.flatMap((column, h) =>
        column.slides.map((slide, v) => {
          // The effects a slide names for its steps; a slide with none says nothing.
          const fx = fxPlanOf(slide, deck.theme);
          return { id: slide.id, number: plan.numbers.get(slide.id) ?? 0, backup: v > 0, h, v, ...(hasFx(fx) ? { fx } : {}), ...(animations?.data.has(slide.id) ? { animations: animations.data.get(slide.id) } : {}) };
        }),
      ),
      ...(animations?.frames ? { animations: animations.frames } : {}),
    },
    pictures,
    ...(voice ? { sounds: voice.sounds } : {}),
  });
  // Put together as a Blob too, piece by piece: the page is never in memory as one long string.
  const bytes = new Uint8Array(await new Blob(pieces).arrayBuffer());
  return { file: { name: options.name ?? fileName(deck.title), bytes, type: "text/html" }, warnings };
}
