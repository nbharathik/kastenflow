// Runs an animation out of sight and keeps what it shows: its still, its steps and what it says about itself. A program is always run
// before it is kept, so the code and the picture of it go into the file as one change, which one Undo takes back.

import "./setup";

import { type AnimationFile, type AnimationSettings, type CheckResult, checkAnimation, drawnFrom, editAnimation, readAnimation, stillOf, writeAnimation } from "@kasten-slides/animation";

import type { AnimationDoc } from "../../lib/vault/animation-types";
import type { VaultClient } from "../../lib/vault/types";
import { assetInputs, type InputReader } from "./use-animation";

let last: Promise<unknown> = Promise.resolve();
/** One program at a time: many that start together would hold up the window. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work, work);
  last = mine.catch(() => {
    // Said to whoever asked for it; the next one goes on.
  });
  return mine;
}

/** Runs `file` with the inputs the vault has for it, and says in words what is wrong with it. */
export async function checkCode(client: InputReader, file: AnimationFile, signal?: AbortSignal): Promise<CheckResult> {
  const inputs = await assetInputs(client, file);
  return inTurn(() => checkAnimation(file, { inputs, signal }));
}

/** A program with its settings as a file that is not in the vault yet. */
export const fileOf = (settings: AnimationSettings, code: string): AnimationFile => readAnimation(writeAnimation({ settings, code }));

/** What is kept of a drawn program. One that does not run keeps the picture it had. */
async function drawn(client: InputReader, file: AnimationFile): Promise<{ still?: string; settings: Partial<AnimationSettings> }> {
  const inputs = await assetInputs(client, file);
  try {
    const { still, settings } = await inTurn(() => stillOf(file, { inputs }));
    return { still, settings };
  } catch {
    return { settings: {} };
  }
}

/** Runs the program at `path` and keeps its new still and steps. Rejects when it does not run. */
export async function drawStill(client: VaultClient, path: string): Promise<AnimationDoc> {
  const doc = await client.animation(path);
  const file = readAnimation(doc.text);
  const inputs = await assetInputs(client, file);
  const { still, settings } = await inTurn(() => stillOf(file, { inputs }));
  return client.editAnimation(path, { still, settings }, doc.hash);
}

/** Changes the code or the settings of the animation in `doc`, with the picture of what it then shows. */
export async function saveChange(client: VaultClient, doc: AnimationDoc, change: { code?: string; settings?: Partial<AnimationSettings> }): Promise<AnimationDoc> {
  const before = readAnimation(doc.text);
  const after = readAnimation(editAnimation(doc.text, change));
  if ((await drawnFrom(after)) === (await drawnFrom(before))) return client.editAnimation(doc.path, change, doc.hash);
  // A program nobody here has seen is not run because a word or a number beside it changed: it waits for Play.
  if (change.code === undefined && !(await client.animationKnown(doc.codeHash))) return client.editAnimation(doc.path, change, doc.hash);
  const { still, settings } = await drawn(client, after);
  // Words the person wrote just now win over those the program says about itself.
  return client.editAnimation(doc.path, { ...change, ...(still !== undefined && { still }), settings: { ...settings, ...change.settings } }, doc.hash);
}

/** Keeps a new animation with its picture. */
export async function keepNew(client: VaultClient, settings: AnimationSettings, code: string): Promise<AnimationDoc> {
  const { still, settings: more } = await drawn(client, fileOf(settings, code));
  return client.createAnimation({ settings: { ...more, ...settings }, code, still });
}

/**
 * Draws what an agent of this computer wrote while the app was closed (`animationsToDraw`), one after another. A file that came from
 * elsewhere is not run here: its program waits for a click on Play, as everywhere.
 */
export async function drawPaths(client: VaultClient, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    // One that is gone or does not run keeps the picture it has; its panel says why.
    await drawStill(client, path).catch(() => {});
  }
}
