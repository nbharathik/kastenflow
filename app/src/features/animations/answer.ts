// An agent asked to look at an animation. The app hands this window the whole file and says whether its program may run; the window runs
// it out of sight in the sealed frame, and answers with text: what is wrong, the steps, the still for the file, and a picture (a sheet of
// every step, or one moment). A program nobody here has seen is not run: its still is drawn instead. Nothing here touches the vault.

import "./setup";

import { type AnimationFile, type CheckResult, checkAnimation, drawnFrom, type Picture, pngOf, readAnimation, stillOf } from "@kasten-slides/animation";
import { invoke } from "@tauri-apps/api/core";

import { base64Of } from "../diagrams/draw-png";
import { pngOfSvg } from "../diagrams/picture";
import { useWorkspace } from "../workspace/store";
import { assetInputs, type InputReader } from "./use-animation";

/** What the app asks the window to look at. */
export interface CheckJob {
  id: string;
  /** The whole file: it may be in no vault yet. */
  text: string;
  /** Whether its program may run here. */
  run: boolean;
  /** One moment in full instead of the sheet: the step from 0, and the seconds into it (its end when left out). */
  step: number | null;
  time: number | null;
  maxPng: number;
  maxStill: number;
}

/** What draws; a test gives its own. */
export interface AnswerDeps {
  client(): InputReader | null;
  check(file: AnimationFile, inputs: Record<string, string>): Promise<CheckResult>;
  moment(file: AnimationFile, inputs: Record<string, string>, at: { step: number; time: number }): Promise<string>;
  /** Pixels of an SVG file, no side longer than `side`. */
  pixels(svg: string, side: number): Promise<Uint8Array>;
  inside(svg: string, file: AnimationFile, width: number): Promise<Uint8Array>;
  answer(id: string, answer: { png: string } | { error: string }): Promise<unknown>;
}

const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

const realDeps: AnswerDeps = {
  client: () => useWorkspace.getState().client,
  check: (file, inputs) => checkAnimation(file, { inputs }),
  moment: async (file, inputs, at) => (await stillOf(file, { inputs, at })).still,
  pixels: (svg, side) => pngOfSvg(svg, 1, side),
  inside: async (svg, file, width) => bytesOf(await pngOf(svg, file, width)),
  // The one command every picture the app asked for comes back with; its text is whatever the asker reads.
  answer: (id, answer) => invoke("diagram_png_answer", { id, ...answer }),
};

/** How wide the pictures are tried, the first that is small enough is sent. */
const WIDTHS = [1600, 1280, 960, 640, 400];

async function fitting(most: number, draw: (width: number) => Promise<Uint8Array>): Promise<string | undefined> {
  for (const width of WIDTHS) {
    const bytes = await draw(width);
    if (bytes.length <= most) return base64Of(bytes);
  }
  return undefined;
}

/** A sheet as it is, or smaller when it is too large to send. */
async function sheetOf(sheet: Blob, most: number, pixels: AnswerDeps["pixels"]): Promise<string | undefined> {
  const bytes = await bytesOf(sheet);
  if (bytes.length <= most) return base64Of(bytes);
  const url = `data:image/png;base64,${base64Of(bytes)}`;
  const bitmap = await createImageBitmap(sheet);
  const { width, height } = bitmap;
  bitmap.close();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="${url}"/></svg>`;
  return fitting(most, (side) => pixels(svg, side));
}

/** What goes into the file of a program that ran. */
async function kept(file: AnimationFile, result: CheckResult, still: Picture, most: number): Promise<object> {
  if (still.svg.length > most) return {};
  let at = 0;
  const steps = result.steps.map((step) => {
    const one = { ...step, at: Math.round(at * 1000) / 1000 };
    at += step.seconds;
    return one;
  });
  const settings = { still: { of: await drawnFrom(file), step: still.step, time: Math.round(still.time * 1000) / 1000 }, steps, ...(result.description && { description: result.description }) };
  return { still: still.svg, settings };
}

async function look(job: CheckJob, deps: AnswerDeps): Promise<object> {
  const file = readAnimation(job.text);
  if (!job.run) return { png_base64: await fitting(job.maxPng, (side) => deps.pixels(job.text, side)) };
  const client = deps.client();
  const inputs = client ? await assetInputs(client, file) : {};
  const result = await deps.check(file, inputs);
  const { error, warnings, steps, seconds, controls, logs, sheet, still } = result;
  const told = { error, warnings, steps, seconds, controls, logs, ...(still && (await kept(file, result, still, job.maxStill))) };
  if (error || job.step === null) return { ...told, png_base64: sheet ? await sheetOf(sheet, job.maxPng, deps.pixels) : undefined };
  const step = steps[job.step];
  if (!step) throw new Error(`There is no step ${job.step + 1}; it has ${steps.length}`);
  const svg = await deps.moment(file, inputs, { step: job.step, time: job.time ?? step.seconds });
  return { ...told, png_base64: await fitting(job.maxPng, (width) => deps.inside(svg, file, width)) };
}

/** Looks at one animation and tells the app what came of it. Never throws: the app is told why instead. */
export async function answerCheckJob(job: CheckJob, deps: AnswerDeps = realDeps): Promise<void> {
  try {
    await deps.answer(job.id, { png: JSON.stringify(await look(job, deps)) });
  } catch (err) {
    const why = err instanceof Error ? err.message : "This window could not run the animation";
    // If even telling fails the request times out on the app's side.
    await deps.answer(job.id, { error: why }).catch(() => {});
  }
}
