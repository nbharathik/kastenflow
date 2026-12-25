// What a person chose for each kind of file, kept in this browser so that the next export begins with it.

import { DEFAULT_PNG, type PngOptions, type PngScale } from "../../export/png.ts";
import type { DialogName } from "../ui-state.ts";
import { readChoice, readFlag, writeChoice, writeFlag } from "../ui-prefs.ts";

export type ExportFormat = "pdf" | "pptx" | "png" | "html" | "markdown";
export type PptxSteps = "animate" | "expand" | "final";
export type PageSteps = PngOptions["steps"];

export const FORMATS: readonly { value: ExportFormat; label: string; title: string; save: string }[] = [
  { value: "pdf", label: "PDF", title: "PDF document", save: "Save PDF" },
  { value: "pptx", label: "PowerPoint", title: "Microsoft PowerPoint", save: "Save PowerPoint" },
  { value: "png", label: "Pictures", title: "PNG pictures", save: "Save pictures" },
  { value: "html", label: "Web page", title: "Web page", save: "Save web page" },
  { value: "markdown", label: "Outline", title: "Markdown outline", save: "Save outline" },
];

/** The dialog's names in the window's state, by the format each opens on. */
export const DIALOG_OF: Record<ExportFormat, DialogName> = { pdf: "export", pptx: "pptx", png: "png", html: "web", markdown: "outline" };

export interface ExportChoices {
  scope: PngOptions["scope"];
  /** Pages of a PDF or a printout, and pictures, for a slide with steps. */
  steps: PageSteps;
  pptxSteps: PptxSteps;
  scale: PngScale;
  /** Whether the speaker notes come with the file, for each format that can hold them. */
  notes: Record<"pdf" | "pptx" | "html" | "markdown", boolean>;
}

const KEY = "ks-export";
const SCALES = ["1", "2", "4"] as const;
/** A web page is handed to an audience and a PDF is the slides alone; the other two are for going on with the work. */
const NOTES: ExportChoices["notes"] = { pdf: false, pptx: true, html: false, markdown: true };
const NOTED = Object.keys(NOTES) as (keyof typeof NOTES)[];

/** The choices of the last time. Which slides is asked anew each time: a file with one slide in it should never come as a surprise. */
export function readChoices(): ExportChoices {
  return {
    scope: "all",
    steps: readChoice<PageSteps>(`${KEY}-steps`, ["final", "each"], DEFAULT_PNG.steps),
    pptxSteps: readChoice<PptxSteps>(`${KEY}-pptx-steps`, ["animate", "expand", "final"], "animate"),
    scale: Number(readChoice(`${KEY}-size`, SCALES, "2")) as PngScale,
    notes: Object.fromEntries(NOTED.map((format) => [format, readFlag(`${KEY}-notes-${format}`, NOTES[format])])) as ExportChoices["notes"],
  };
}

export function keepChoices({ steps, pptxSteps, scale, notes }: ExportChoices): void {
  writeChoice(`${KEY}-steps`, steps);
  writeChoice(`${KEY}-pptx-steps`, pptxSteps);
  writeChoice(`${KEY}-size`, String(scale));
  for (const format of NOTED) writeFlag(`${KEY}-notes-${format}`, notes[format]);
}
