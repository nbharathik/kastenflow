// What a deck can be saved as and the choices of each kind, remembered from one time to the next on this computer: how a slide with
// steps goes to PowerPoint is asked once, and is there the next time.

import type { Deck, Element, ExportOptions, Slide } from "@kasten-slides/wasm";

import type { AnimationsAs } from "../../export/animation-pictures.ts";
import type { PngOptions, PngScale } from "../../export/png.ts";
import type { PrintOptions } from "../../export/print.tsx";
import { cropFrame } from "../../render/crop.ts";
import type { EditorUi } from "../ui-state.ts";
import type { IconName } from "../ui/icons.ts";

export type ExportKind = "pdf" | "handout" | "pptx" | "png" | "html" | "markdown" | "print";

/** What a page of a handout has: a slide with its notes, or two, three or six slides. */
export type Sheets = "notes" | "2" | "3" | "6";

export interface ExportChoices {
  /** The kind chosen last. */
  kind: ExportKind;
  pdf: { steps: PrintOptions["steps"] };
  handout: { sheet: Sheets };
  pptx: { scope: PngOptions["scope"]; steps: NonNullable<ExportOptions["steps"]>; notes: boolean; animations: AnimationsAs; includeHidden: boolean; cutCropped: boolean };
  png: { scope: PngOptions["scope"]; scale: PngScale; steps: PngOptions["steps"] };
  html: { notes: boolean; voice: boolean; cutCropped: boolean };
  print: { sheet: Sheets | "slide"; steps: PrintOptions["steps"] };
}

export const KINDS: readonly { kind: ExportKind; label: string; about: string; icon: IconName }[] = [
  { kind: "pdf", label: "PDF", about: "A page for each slide. The words can be searched and copied, and the links work.", icon: "file-text" },
  { kind: "handout", label: "Handout", about: "Slides on paper pages, as a PDF: with your notes, or several to a page.", icon: "notebook-pen" },
  { kind: "pptx", label: "PowerPoint", about: "A file to go on with in PowerPoint, Keynote or Google Slides.", icon: "presentation" },
  { kind: "png", label: "Pictures", about: "A PNG picture of each slide.", icon: "file-image" },
  { kind: "html", label: "Web page", about: "One file that shows the deck in any browser, also without a network.", icon: "globe" },
  { kind: "markdown", label: "Outline", about: "The words and the notes as Markdown text.", icon: "list" },
  { kind: "print", label: "Print", about: "On paper, by the system’s print window.", icon: "printer" },
];

const FIRST: ExportChoices = {
  kind: "pdf",
  pdf: { steps: "final" },
  handout: { sheet: "notes" },
  pptx: { scope: "all", steps: "animate", notes: true, animations: "still", includeHidden: false, cutCropped: true },
  png: { scope: "all", scale: 2, steps: "final" },
  html: { notes: false, voice: true, cutCropped: true },
  print: { sheet: "slide", steps: "final" },
};

const KEY = "ks-export";

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** The choices as they were left; what is not there, or is of another version, is as at the beginning. */
export function readChoices(): ExportChoices {
  let kept: Record<string, Record<string, unknown> | undefined> & { kind?: unknown } = {};
  try {
    kept = (JSON.parse(localStorage.getItem(KEY) ?? "{}") as typeof kept | null) ?? {};
  } catch {
    // Nothing usable is remembered.
  }
  const steps = ["final", "each"] as const;
  return {
    kind: oneOf(kept.kind, KINDS.map(({ kind }) => kind), FIRST.kind),
    pdf: { steps: oneOf(kept.pdf?.["steps"], steps, FIRST.pdf.steps) },
    handout: { sheet: oneOf(kept.handout?.["sheet"], ["notes", "2", "3", "6"] as const, FIRST.handout.sheet) },
    // Hidden slides and the cropped parts of pictures in a file that is handed on are asked for each time, as the notes of a web page are.
    pptx: { scope: FIRST.pptx.scope, steps: oneOf(kept.pptx?.["steps"], ["animate", "expand", "final"] as const, FIRST.pptx.steps), notes: kept.pptx?.["notes"] !== false, animations: oneOf(kept.pptx?.["animations"], ["still", "steps", "film"] as const, FIRST.pptx.animations), includeHidden: false, cutCropped: true },
    png: { scope: FIRST.png.scope, scale: oneOf(kept.png?.["scale"], [1, 2, 4] as const, FIRST.png.scale), steps: oneOf(kept.png?.["steps"], steps, FIRST.png.steps) },
    // Notes in a page that is handed on are asked for each time: a choice of last month would give them away unseen.
    html: { ...FIRST.html },
    print: { sheet: oneOf(kept.print?.["sheet"], ["slide", "notes", "2", "3", "6"] as const, FIRST.print.sheet), steps: oneOf(kept.print?.["steps"], steps, FIRST.print.steps) },
  };
}

export function keepChoices(choices: ExportChoices): void {
  try {
    // Printing has its own key and its own entry in the menu: the dialog opens at the last kind of file.
    localStorage.setItem(KEY, JSON.stringify(choices.kind === "print" ? { ...choices, kind: readChoices().kind } : choices));
  } catch {
    // Nothing is remembered; the choices still hold for this file.
  }
}

/** Whether a slide stays out of a PowerPoint file unless it is asked for: PowerPoint has no backup slides, so there they are hidden ones. */
export const isAway = (slide: Slide): boolean => slide.hidden === true || slide.backup === true;

/** Whether a picture of the deck is cropped. */
export function hasCropped(deck: Deck): boolean {
  const cropped = (elements: readonly Element[]): boolean => elements.some((element) => (element.type === "group" ? cropped(element.children) : element.type === "image" && cropFrame(element.crop) !== null));
  return cropped([...deck.slides, ...(deck.theme.layouts ?? [])].flatMap((one) => one.elements ?? [])) || cropped(deck.theme.master ?? []);
}

/** The pages of a handout or a printout, as the maker of pages asks for them. */
export function pagesFor(sheet: Sheets | "slide", steps: PrintOptions["steps"] = "final"): PrintOptions {
  if (sheet === "slide") return { steps, notes: false };
  return sheet === "notes" ? { steps, notes: true } : { steps, notes: false, perPage: Number(sheet) as 2 | 3 | 6 };
}

/** The kind the dialog was asked to open at, by the window it opens in. */
const asked = new WeakMap<EditorUi, ExportKind>();

/** Opens the dialog, at one kind when that is what was asked for. */
export function openExport(ui: EditorUi, kind?: ExportKind): void {
  if (kind) asked.set(ui, kind);
  else asked.delete(ui);
  ui.openDialog("export");
}

export const askedKind = (ui: EditorUi): ExportKind | undefined => asked.get(ui);
export const forgetAsked = (ui: EditorUi): void => void asked.delete(ui);
