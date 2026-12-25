// Pages as Markdown files any editor reads: one file, or a folder with the pictures beside it, or for a project a folder like its tree.

import type { Target } from "@kastenflow/web-viewer/render";

import { readableDate } from "../../../lib/dates";
import { freeName } from "../collect/assets";
import { fileStem } from "../names";
import type { ExportChoices, ExportDoc, ExportSet, OutFile, Writer } from "../types";
import { pageText } from "./blocks";
import { headText } from "./head";
import { addressOf, paragraphText, type Around } from "./inline";

const TYPE = "text/markdown";

/** A heading's name in an address, as GitHub and most others make it. */
export const headingSlug = (heading: string): string => heading.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, "").replace(/ /g, "-");

/** Where each page goes: beside its siblings, its own sub-pages in a folder of its name. The first page's are beside it. */
export function placesOf(docs: readonly Pick<ExportDoc, "path" | "title" | "depth">[]): Map<string, string> {
  const places = new Map<string, string>();
  const taken = new Map<string, Set<string>>([["", new Set(["assets", "assets.md"])]]);
  /** The folder for what sits below the last page of each depth. */
  const below: string[] = [];
  docs.forEach((doc, i) => {
    const depth = Math.min(doc.depth, below.length);
    const folder = depth === 0 ? "" : below[depth - 1]!;
    const names = taken.get(folder) ?? new Set<string>();
    taken.set(folder, names);
    const name = freeName(`${fileStem(doc.title)}.md`, names);
    places.set(doc.path, folder + name);
    below.length = depth;
    below.push(i === 0 && depth === 0 ? "" : `${folder}${name.slice(0, -3)}/`);
  });
  return places;
}

/** `to` as it is reached from the file `from`; both are paths in the export. */
function relative(from: string, to: string): string {
  const here = from.split("/").slice(0, -1);
  const there = to.split("/");
  let same = 0;
  while (same < here.length && same < there.length - 1 && here[same] === there[same]) same++;
  return [...here.slice(same).map(() => ".."), ...there.slice(same).map(addressOf)].join("/");
}

function commentsText(doc: ExportDoc, around: Around): string {
  const items = doc.comments.map((c, i) => {
    const about = c.quote ? `“${c.quote.trim()}”: ` : c.section ? `${c.section}: ` : "";
    const by = [c.author, c.created ? readableDate(c.created) : ""].filter(Boolean).join(", ");
    return `${i + 1}. ${paragraphText([{ type: "text", text: `${about}${c.text.trim().replace(/\s*\n\s*/g, " ")}${by ? ` (${by})` : ""}` }], around)}`;
  });
  return items.length > 0 ? `---\n\n**Comments**\n\n${items.join("\n")}` : "";
}

function docText(doc: ExportDoc, set: ExportSet, choices: ExportChoices, places: Map<string, string>, used: Set<string>): string {
  const own = places.get(doc.path)!;
  const around: Around = {
    link(target: Target) {
      if (target.to === "web") return target.href;
      if (target.to === "heading") return `#${addressOf(headingSlug(target.heading))}`;
      const place = target.to === "note" ? places.get(target.path) : undefined;
      if (!place || target.to !== "note") return null;
      const heading = target.heading ? `#${addressOf(headingSlug(target.heading))}` : "";
      return place === own && heading ? heading : relative(own, place) + heading;
    },
    picture(picture) {
      if (picture.from === "web") return /[\s()<>]/.test(picture.href) ? `<${picture.href.replace(/[\s<>]/g, encodeURIComponent)}>` : picture.href;
      const asset = picture.from === "vault" ? set.assets.get(picture.path) : undefined;
      if (!asset) return null;
      used.add(asset.name);
      return relative(own, `assets/${asset.name}`);
    },
  };
  const title = `# ${paragraphText([{ type: "text", text: doc.title.replace(/\s+/g, " ") }], around)}`;
  return `${headText(doc, choices.facts)}${[title, pageText(doc.page, around), choices.comments ? commentsText(doc, around) : ""].filter(Boolean).join("\n\n")}\n`;
}

export const write: Writer = async (set, choices, job) => {
  const places = placesOf(set.docs);
  const used = new Set<string>();
  const files: OutFile[] = [];
  const total = set.docs.length;
  for (const doc of set.docs) {
    job.signal?.throwIfAborted();
    job.progress?.({ doing: total === 1 ? "Writing the page" : "Writing the pages", done: files.length, total });
    files.push({ name: places.get(doc.path)!, bytes: new TextEncoder().encode(docText(doc, set, choices, places, used)), type: TYPE });
    // A long project lets the window draw between its pages.
    await new Promise((next) => setTimeout(next, 0));
  }
  const pictures = [...set.assets.values()].filter((asset) => used.has(asset.name));
  if (files.length === 1 && pictures.length === 0) return { name: files[0]!.name, files };
  return { name: fileStem(set.title), files: [...files, ...pictures.map((asset) => ({ name: `assets/${asset.name}`, bytes: asset.bytes, type: asset.type }))] };
};
