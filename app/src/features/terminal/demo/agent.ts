// An agent for the browser preview: it prints as one does, and says after
// each step that it changed something. `changed` makes the next change show.

import type { Around, Fake } from "./backend";
import { Line } from "./line";

const STEP_MS = 700;
const dim = (text: string) => `\u001b[2m${text}\u001b[0m`;
const green = (text: string) => `\u001b[32m${text}\u001b[0m`;

const STEPS = [
  "Checked the settings",
  "Updated library/weekly-plan.md",
  "Wrote scratch.txt",
  "Looked at library/old-ideas.md",
  "Updated the meeting notes",
  "Wrote library/trip-to-lisbon.md",
  "Updated library/reading-list.md",
];

const PROMPT = "\r\n> ";

export function fakeAgent({ print, exit }: Around, changed: () => void): Fake {
  let step = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const go = () => {
    timer = setTimeout(() => {
      print(`${green("●")} ${STEPS[step]}\r\n`);
      changed();
      step++;
      if (step < STEPS.length) return go();
      timer = null;
      print(`\r\nDone. Type something, or exit.${PROMPT}`);
    }, STEP_MS);
  };
  const line = new Line(
    print,
    (said) => {
      if (said.trim() === "exit" || said.trim() === "/exit") {
        stop();
        print("\r\n");
        return exit(0);
      }
      if (timer) return;
      print(said.trim() ? `\r\n${dim("This is a preview, so nothing is asked of an agent.")}${PROMPT}` : PROMPT);
    },
    () => {
      const was = timer !== null;
      stop();
      print(`${was ? dim("Stopped") : ""}${PROMPT}`);
    },
  );
  print(`\u001b[1mClaude Code\u001b[0m ${dim("(preview)")}\r\n\r\n> Tidy my reading notes\r\n\r\n`);
  go();
  // An agent that waits for the next word still counts as at work: its talk would be lost.
  return { typed: (data) => line.typed(data), busy: () => true, stop };
}
