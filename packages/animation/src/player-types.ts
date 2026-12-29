// What a player says and is told: its state, the moments, what people did inside, and what a frame answers when it is asked.

import type { AnimationFile, StepInfo } from "./file";
import type { Formula } from "./tex";
import type { AnimationTheme } from "./theme";

/** A step of the program as it was built. */
export interface Step extends Omit<StepInfo, "at" | "auto"> {
  loop: boolean;
  /** Whether it goes on with the next by itself. */
  auto: boolean;
  notes: string;
}
/** A moment: a step, the seconds in it, and how long the clock ran on while steps waited. */
export interface Moment {
  step: number;
  time: number;
  carried?: number;
}
/** What a person did inside, to be done in another window too. */
export interface AnimationEvent {
  on: string;
  kind: string;
  value?: unknown;
  held?: boolean;
  at: number;
}
export interface PointerMove {
  kind: string;
  x: number;
  y: number;
  down: boolean;
}
export interface Fault {
  message: string;
  /** The line of the program, counted from 1. */
  line: number | null;
  /** `stuck` was ended for running or talking too much; the others are mistakes in the program. */
  kind: "program" | "stuck";
  /** What was noticed before it stopped, and what the program wrote with `console.log`: often the cause is there. */
  warnings?: { message: string; line: number | null }[];
  logs?: string[];
}
export interface PlayerState extends Moment {
  phase: "loading" | "ready" | "failed" | "closed";
  playing: boolean;
  /** Whether the step has come to its end. */
  resting: boolean;
  steps: Step[];
  /** It goes on by itself, without an end. */
  endless: boolean;
  /** It is a page of its own (HTML), not made with the library alone. */
  web: boolean;
  controls: { name: string; kind: string }[];
  /** What the program says the picture shows (`description("...")`). */
  about: string;
  fault: Fault | null;
  warnings: { message: string; line: number | null }[];
  logs: string[];
  /** How long the last moment took to draw, in milliseconds. */
  cost: number;
}

/** One line of words as it stands in the picture, in the picture's units. */
export interface WordsReport {
  text: string;
  box: [number, number, number, number];
  size: number;
  solid: number;
  lines: number;
  line: number | null;
  weight: number;
  contrast: number;
  /** What was drawn over it: it hides the words, or a line runs through them. */
  under?: { by: string; line: number | null; struck: boolean };
}
export interface Report {
  words: WordsReport[];
  /** How many things can be seen. */
  seen: number;
  /** Things that stand partly outside the picture. */
  out: { name: string; line: number | null }[];
  cost: number;
}
export interface Answer extends Moment {
  /** The still as the inside of an SVG, and whether it is drawn with the library alone. */
  svg?: string;
  plain?: boolean;
  report?: Report;
  /** A short mark of the picture: the same mark is the same picture. */
  mark?: string;
  again?: string;
  events?: AnimationEvent[];
}
export type Want = "still" | "report" | "mark" | "again" | "state";

export interface PlayerOptions {
  /** Where the frame is put. It fills this element. */
  holder: HTMLElement;
  file: Pick<AnimationFile, "code" | "settings" | "width" | "height">;
  /** The values of inputs that are files of the vault, by the input's name; the others stand in the file. */
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  /** At the end of a step it waits for `next` (a show) or goes on after a short stop (a page). */
  hold?: boolean;
  loop?: boolean;
  /** What to do as soon as it is built: the moment to stand at, whether to play, and what was done in another window. */
  start?: { at?: Moment; play?: boolean; events?: AnimationEvent[] };
  onState?: (state: PlayerState) => void;
  onEvent?: (event: AnimationEvent) => void;
  onPointer?: (move: PointerMove) => void;
  /** A key that is the show's: pressed inside, and not used there. */
  onKey?: (key: { key: string; shift: boolean }) => void;
  /** The pointer moved over it. */
  onOver?: () => void;
}

export interface Player {
  readonly state: PlayerState;
  /** The formulas it asked for so far, as outlines. */
  readonly formulas: Readonly<Record<string, Formula | null>>;
  play(): void;
  pause(): void;
  /** From the very beginning, as if nobody had touched it. */
  restart(): void;
  /** The next step, or false when there is none. */
  next(): boolean;
  /** The end of the step before, or false when this is the first. */
  back(): boolean;
  /** `keep`: what a click set off goes on (a small correction of the clock, and no other moment of the story). */
  goTo(step: number, time?: number, options?: { play?: boolean; carried?: number; end?: boolean; keep?: boolean }): void;
  setHold(hold: boolean): void;
  setLoop(loop: boolean): void;
  /** Does what was done in another window. */
  send(event: AnimationEvent): void;
  pointer(move: PointerMove): void;
  /** Asks what is seen, at a moment or now. */
  ask(want: Want[], at?: Moment): Promise<Answer>;
  close(): void;
}
