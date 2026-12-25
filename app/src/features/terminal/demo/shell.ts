// A shell for the browser preview. It says back what it does not know.

import type { Around, Fake } from "./backend";
import { Line } from "./line";

const PROMPT = "\u001b[32mnotes\u001b[0m $ ";

const COLOURS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];
const colours = (from: number) => COLOURS.map((name, i) => `\u001b[${from + i}m${name}\u001b[0m`).join(" ");

const ANSWERS: Record<string, string> = {
  help: "help  ls  colours  links  many  sleep  exit",
  ls: "\u001b[34mjournal\u001b[0m  \u001b[34mlibrary\u001b[0m  README.md",
  colours: `${colours(30)}\r\n${colours(90)}`,
  links: "https://example.com/ and library/welcome.md",
  many: Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join("\r\n"),
};

const SLEEP_MS = 60_000;

export function fakeShell({ print, exit }: Around): Fake {
  let sleeping: ReturnType<typeof setTimeout> | null = null;
  const wake = () => {
    if (sleeping) clearTimeout(sleeping);
    sleeping = null;
  };
  const run = (line: string) => {
    if (sleeping) return;
    const command = line.trim();
    print("\r\n");
    if (command === "exit") return exit(0);
    if (command === "sleep") {
      sleeping = setTimeout(() => {
        sleeping = null;
        print(PROMPT);
      }, SLEEP_MS);
      return;
    }
    if (command) print(`${ANSWERS[command] ?? command}\r\n`);
    print(PROMPT);
  };
  const line = new Line(print, run, () => {
    wake();
    print(`^C\r\n${PROMPT}`);
  });
  print(`A shell for the preview. Type help for what it knows.\r\n${PROMPT}`);
  return { typed: (data) => line.typed(data), busy: () => sleeping !== null, stop: wake };
}
