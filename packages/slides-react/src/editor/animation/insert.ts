// Putting a living animation on the shown slide: as a picture is put there, at the file's own proportions and never cropped. How many
// clicks it takes comes from the file, and the engine gives the slide the steps for it, so the whole is one step of undo.

import { clickSteps } from "../../animation/use.ts";
import { type Picture, insertPictures } from "../gallery/pictures.ts";
import type { AnimationHost } from "../animation-host.ts";
import type { EditorSession } from "../session/session.ts";

/** The size, the words about it and the clicks of an animation, as its file says them. */
async function readFrom(animations: AnimationHost, path: string): Promise<Picture> {
  const [{ readAnimation }, { text }] = await Promise.all([import("@kasten-slides/animation/file"), animations.open(path)]);
  const { settings, width, height } = readAnimation(text);
  const steps = clickSteps(settings.steps);
  return { path, size: { w: width, h: height }, alt: settings.description?.trim() || settings.title, animation: steps.length > 1 ? { steps } : {} };
}

/** A picture that was picked, dropped or pasted and is an animation. One whose file cannot be read stays the picture it is. */
export async function asAnimation(session: EditorSession, picture: Picture): Promise<Picture> {
  const { animations } = session.host;
  if (!animations) return picture;
  return readFrom(animations, picture.path).catch(() => picture);
}

/** Puts the animation at `path` in the empty picture slot, in the free place, or with its middle at `at`. Resolves to its element's id. */
export async function insertAnimation(session: EditorSession, path: string, at?: { x: number; y: number }): Promise<string | undefined> {
  const { animations } = session.host;
  if (!animations) return undefined;
  return insertPictures(session, [await readFrom(animations, path)], at)[0];
}

/** Keeps an animation with the host and resolves to its path. The same one kept before is not kept twice. */
export async function keepAnimation(animations: AnimationHost, text: string): Promise<string> {
  if (!animations.create) throw new Error("Animations cannot be kept here.");
  const { readAnimation, settingsText } = await import("@kasten-slides/animation/file");
  const file = readAnimation(text);
  const { title } = file.settings;
  const same = (other: string): boolean => {
    const { code, settings } = readAnimation(other);
    return code === file.code && settingsText(settings) === settingsText(file.settings);
  };
  for (const entry of (await animations.list?.()) ?? []) {
    // One that cannot be opened is not the same one.
    if (entry.title === title && (await animations.open(entry.path).then((opened) => same(opened.text)).catch(() => false))) return entry.path;
  }
  return animations.create({ title, text });
}
