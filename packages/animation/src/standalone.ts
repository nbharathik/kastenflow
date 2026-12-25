// An animation as one page that needs nobody: for a deck or a page exported to a file. The page goes into a frame of the export
// (`<iframe sandbox="allow-scripts" srcdoc="...">`), carries its letters and its formulas with it, asks the network for nothing, and has
// a button for the next step. A script of the export may also drive it, with the messages the app uses (`play`, `pause`, `go`).

import { type AnimationFile, inputValues } from "./file";
import { fontAddress, fontsFor } from "./fonts";
import { type PictureOptions, withPlayer } from "./pictures";
import { familiesOf, LIGHT } from "./theme";

export interface StandaloneOptions extends PictureOptions {
  /** Waits at the end of each step for the button, a key or a message, as in a show. */
  hold?: boolean;
  /** Starts by itself; what the file says when it is left out. */
  auto?: boolean;
  /** Begins again at its end; what the file says when it is left out. */
  loop?: boolean;
  /** The words on the button; `null` leaves the button out, for a page that drives the animation itself. */
  words?: { play: string; next: string; again: string } | null;
}

/** What the page of an animation brings with it: the words of its button, and what the runner is given to load. */
export interface StandaloneJob {
  words: { play: string; next: string; again: string } | null;
  load: Record<string, unknown> & { width: number; height: number; fonts: { family: string; weight: string; style?: string; range?: string; data: string }[] };
}

/** The page of one animation. Fails with the program's own fault when it does not run. */
export async function standalonePage(file: AnimationFile, options: StandaloneOptions = {}): Promise<string> {
  const [job, { runnerPage }] = await Promise.all([standaloneJob(file, options), import("./runner-source")]);
  return runnerPage(job);
}

/** The frame's page without any work in it, for a page that holds several animations and keeps this once (see `runnerText`). */
export const standaloneRunner = async (): Promise<string> => (await import("./runner-source")).runnerText();

/** What one animation needs to stand alone. Fails with the program's own fault when it does not run. */
export async function standaloneJob(file: AnimationFile, options: StandaloneOptions = {}): Promise<StandaloneJob> {
  const inputs = { ...inputValues(file), ...options.inputs };
  // It is run once here, to know that it runs and which formulas it needs.
  const tex = await withPlayer(file, options, async (player, state) => {
    for (let step = 0; step < state.steps.length; step++) await player.ask([], { step, time: state.steps[step]!.seconds });
    return player.formulas;
  });
  const fonts = (await fontsFor(familiesOf(options.theme ?? LIGHT), `aé0${file.code}${JSON.stringify(inputs)}`)).map((f) => ({ ...f, data: fontAddress(f.data) }));
  const { guardedProgram } = await import("./guard");
  const { code, unread } = guardedProgram(file.code);
  return {
    words: options.words === undefined ? { play: "Play", next: "Next", again: "Play again" } : options.words,
    load: {
      type: "load",
      code,
      unread,
      width: file.width,
      height: file.height,
      inputs,
      theme: options.theme ?? LIGHT,
      fonts,
      tex,
      hold: options.hold ?? true,
      loop: options.loop ?? file.settings.loop === true,
      seconds: file.settings.seconds,
      play: options.auto ?? file.settings.start !== "click",
      events: [],
    },
  };
}
