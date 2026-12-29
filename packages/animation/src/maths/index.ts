// The maths commands every formula in the window is drawn with: pages, slides, animations and their exports take them from here, and
// hear when they change.

import { katexMacros, readMathCommands } from "./read";

export { katexMacros, readMathCommands } from "./read";
export type { MathCommand, MathCommands, MathMistake } from "./read";

let text = "";
let macros: Readonly<Record<string, string>> = {};
const listeners = new Set<() => void>();

/** Takes the file as it is now. */
export function setMathCommands(next: string): void {
  if (next === text) return;
  text = next;
  macros = katexMacros(readMathCommands(next).commands);
  for (const listener of [...listeners]) listener();
}

/** The file the formulas are drawn with. */
export const mathCommandsText = (): string => text;

/** Whether there is any command. */
export const hasMathMacros = (): boolean => Object.keys(macros).length > 0;

/** The commands for one drawing: a copy, since KaTeX writes what a formula defines for itself into it. */
export const mathMacros = (): Record<string, string> => ({ ...macros });

/** Calls `listener` when the commands change; returns how to stop. */
export function onMathCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
