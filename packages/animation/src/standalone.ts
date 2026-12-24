// An animation as one page that needs nobody: for a deck or a page exported to a file. The page goes into a frame of the export
// (`<iframe sandbox="allow-scripts" srcdoc="...">`), carries its letters and its formulas with it, asks the network for nothing, and has
// a button for the next step. A script of the export may also drive it, with the messages the app uses (`play`, `pause`, `go`).

import type { AnimationFile } from "./file";
import { guardLoops, withoutAwait } from "./guard";
import { inputValues, type PictureOptions, withPlayer } from "./pictures";
import { type FrameFont, frameFonts } from "./player";
import { runnerPage } from "./runner-source";
import { LIGHT } from "./theme";

export interface StandaloneOptions extends PictureOptions {
  /** Waits at the end of each step for the button, a key or a message, as in a show. */
  hold?: boolean;
  /** Starts by itself; what the file says when it is left out. */
  auto?: boolean;
  /** The words on the button. */
  words?: { play: string; next: string; again: string };
}

/** Whether a font with this `unicode-range` has a sign of the text. */
export function covers(range: string | undefined, text: string): boolean {
  if (!range) return true;
  const parts = [...range.matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].map((m) => [parseInt(m[1]!, 16), parseInt(m[2] ?? m[1]!, 16)] as const);
  return [...new Set(text)].some((sign) => parts.some(([from, to]) => sign.codePointAt(0)! >= from && sign.codePointAt(0)! <= to));
}

const asAddress = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `url(data:font/woff2;base64,${btoa(out)})`;
};

/** The page of one animation. Fails with the program's own fault when it does not run. */
export async function standalonePage(file: AnimationFile, options: StandaloneOptions = {}): Promise<string> {
  const inputs = options.inputs ?? inputValues(file);
  // It is run once here, to know that it runs and which formulas it needs.
  const tex = await withPlayer(file, options, async (player, state) => {
    for (let step = 0; step < state.steps.length; step++) await player.ask([], { step, time: state.steps[step]!.seconds });
    return player.formulas;
  });
  const text = file.code + JSON.stringify(inputs);
  const fonts = (await frameFonts()).filter((f: FrameFont) => covers(f.range, text)).map((f) => ({ ...f, data: asAddress(f.data) }));
  return runnerPage({
    words: options.words ?? { play: "Play", next: "Next", again: "Play again" },
    load: {
      type: "load",
      code: guardLoops(withoutAwait(file.code).code).code,
      width: file.width,
      height: file.height,
      inputs,
      theme: options.theme ?? LIGHT,
      fonts,
      tex,
      hold: options.hold ?? true,
      loop: file.settings.loop === true,
      seconds: file.settings.seconds,
      play: options.auto ?? file.settings.start !== "click",
      events: [],
    },
  });
}
