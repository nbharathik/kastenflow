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
  /** The words on the button. */
  words?: { play: string; next: string; again: string };
}

/** The page of one animation. Fails with the program's own fault when it does not run. */
export async function standalonePage(file: AnimationFile, options: StandaloneOptions = {}): Promise<string> {
  const inputs = { ...inputValues(file), ...options.inputs };
  // It is run once here, to know that it runs and which formulas it needs.
  const tex = await withPlayer(file, options, async (player, state) => {
    for (let step = 0; step < state.steps.length; step++) await player.ask([], { step, time: state.steps[step]!.seconds });
    return player.formulas;
  });
  const fonts = (await fontsFor(familiesOf(options.theme ?? LIGHT), `aé0${file.code}${JSON.stringify(inputs)}`)).map((f) => ({ ...f, data: fontAddress(f.data) }));
  const [{ guardedProgram }, { runnerPage }] = await Promise.all([import("./guard"), import("./runner-source")]);
  const { code, unread } = guardedProgram(file.code);
  return runnerPage({
    words: options.words ?? { play: "Play", next: "Next", again: "Play again" },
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
      loop: file.settings.loop === true,
      seconds: file.settings.seconds,
      play: options.auto ?? file.settings.start !== "click",
      events: [],
    },
  });
}
