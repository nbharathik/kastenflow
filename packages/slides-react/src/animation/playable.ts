// An animation's file as one slide uses it: the values the slide gives in place of the file's own, and whether it goes round. Small and
// pure; the file itself was read by the animation package.

import type { AnimationFile } from "@kasten-slides/animation/file";

import { type Picture, animationOf } from "./use.ts";

export interface Playable {
  file: AnimationFile;
  /** The values of the inputs that are files of the host, without those the slide gives a value of its own. */
  inputs: Record<string, string>;
}

export function playableOf(element: Picture, file: AnimationFile, assets: Record<string, string>): Playable {
  const { values, loop } = animationOf(element);
  const own = (file.settings.inputs ?? []).filter((input) => Object.hasOwn(values, input.name));
  if (own.length === 0 && loop === null) return { file, inputs: assets };
  const inputs = file.settings.inputs?.map((input) => (Object.hasOwn(values, input.name) ? { ...input, value: values[input.name] as string } : input));
  const settings = { ...file.settings, ...(inputs ? { inputs } : {}), ...(loop === null ? {} : { loop }) };
  const named = new Set(own.map((input) => input.name));
  return { file: { ...file, settings }, inputs: Object.fromEntries(Object.entries(assets).filter(([name]) => !named.has(name))) };
}
