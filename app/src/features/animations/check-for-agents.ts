// An agent asked whether an animation runs. The app hands the window the file's text and the values of its inputs; the window runs the
// program once out of sight in the frame every animation has, and answers with the words of the check, a still for the file, what the
// file notes of the run, and one sheet of small pictures the agent can look at. Nothing is written here, and it does not matter
// whether the animation is for a slide or a page. The app checks what comes back before anyone uses it.

import type { AnimationFile, CheckResult } from "@kasten-slides/animation";

import { base64Of } from "../diagrams/draw-png";
import { answerApp } from "../slides/generator/backend";

/** What the app asks to be checked. */
export interface CheckJob {
  id: string;
  /** The whole text of the `.animation.svg` file. */
  text: string;
  /** The values of the inputs that are files: a table's text, a picture as a `data:` address. */
  inputs: { name: string; text: string }[];
  timeoutMs: number;
  /** The longest still, and the largest sheet: its bytes, and its longer side in pixels. */
  maxStill: number;
  maxSheet: number;
  maxSide: number;
}

export interface CheckAnswer {
  /** It runs. What to put right all the same is in the words. */
  ok: boolean;
  words: string;
  still?: string;
  settings?: CheckResult["settings"];
  sheet_png_base64?: string;
}

/** What does the work: the animation package, and the drawing of a sheet at another size. */
export interface Checker {
  read(text: string): AnimationFile;
  check(file: AnimationFile, options: { inputs: Record<string, string>; signal: AbortSignal }): Promise<CheckResult>;
  say(result: CheckResult): string;
  /** A still as a PNG, `width` pixels wide. */
  png(svg: string, file: AnimationFile, width: number): Promise<Blob>;
  smaller(sheet: Blob, scale: number, maxSide: number): Promise<Blob>;
}

/** How much smaller each try is drawn when the sheet came out too big, and how many tries. */
const SHRINK = 0.7;
const TRIES = 6;

async function smaller(sheet: Blob, scale: number, maxSide: number): Promise<Blob> {
  const picture = await createImageBitmap(sheet);
  const by = Math.min(scale, maxSide / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.floor(picture.width * by)), height: Math.max(1, Math.floor(picture.height * by)) });
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The sheet could not be drawn."))), "image/png"));
}

/** The package, loaded with the first animation that is checked. */
async function theChecker(): Promise<Checker> {
  const [it] = await Promise.all([import("@kasten-slides/animation"), import("./setup")]);
  return { read: it.readAnimation, check: it.checkAnimation, say: it.sayCheck, png: it.pngOf, smaller };
}

const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

/** The sheet within what can be sent, drawn smaller until it fits; none when it never does: the words say it all. */
async function sheetWithin(sheet: Blob, job: CheckJob, it: Checker): Promise<string | undefined> {
  let scale = 1;
  for (let tries = 0; tries < TRIES; tries++, scale *= SHRINK) {
    const bytes = await bytesOf(await it.smaller(sheet, scale, job.maxSide));
    if (bytes.length <= job.maxSheet) return base64Of(bytes);
  }
  return undefined;
}

/** The still within what can be sent: one of very many shapes is kept as a picture of itself. */
async function stillWithin(svg: string, file: AnimationFile, job: CheckJob, it: Checker): Promise<string> {
  if (new TextEncoder().encode(svg).length <= job.maxStill) return svg;
  // Its paper stays a shape of its own, so that the look of a slide can still colour it.
  const paper = /^<rect id="paper"[^>]*\/>/.exec(svg)?.[0] ?? "";
  const png = base64Of(await bytesOf(await it.png(svg.slice(paper.length), file, file.width)));
  return `${paper}<image width="${file.width}" height="${file.height}" href="data:image/png;base64,${png}"/>`;
}

/** Runs the animation once and says what came of it. */
export async function check(job: CheckJob, it: Checker): Promise<CheckAnswer> {
  const file = it.read(job.text);
  const stop = new AbortController();
  // The answer goes back in words before the app stops waiting for it.
  const timer = setTimeout(() => stop.abort(), job.timeoutMs);
  try {
    const result = await it.check(file, { inputs: Object.fromEntries(job.inputs.map(({ name, text }) => [name, text])), signal: stop.signal });
    const words = it.say(result);
    if (result.error || !result.still || !result.settings) return { ok: false, words };
    const sheet = result.sheet ? await sheetWithin(result.sheet, job, it) : undefined;
    return { ok: true, words, still: await stillWithin(result.still.svg, file, job, it), settings: result.settings, ...(sheet && { sheet_png_base64: sheet }) };
  } catch (err) {
    if (stop.signal.aborted) return { ok: false, words: `It took longer than ${Math.round(job.timeoutMs / 1000)} seconds to run through all its steps. Draw fewer things, or use fewer steps.` };
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Checks one animation and tells the app what came of it. Never throws: the app is told why instead. */
export async function answerCheck(job: CheckJob, it?: Checker): Promise<void> {
  let answer: { text: string } | { error: string };
  try {
    answer = { text: JSON.stringify(await check(job, it ?? (await theChecker()))) };
  } catch (err) {
    answer = { error: err instanceof Error ? err.message : String(err) };
  }
  // With no app to hear it there is nothing left to tell; it stops waiting by itself.
  await answerApp(job.id, answer).catch(() => {});
}
