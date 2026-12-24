// Runs one animation in a sealed frame and speaks with it. The frame is its own closed place: it may run its script and nothing else,
// reaches no page, no file and no network, and is given only the program, its inputs, the colours and the letters. Everything it says
// is checked before it is believed; one that floods the window with messages or stops answering is taken away.

import { type AnimationFile, inputValues, type StepInfo } from "./file";
import { fontsFor } from "./fonts";
import { guardedProgram } from "./guard";
import { runnerPage } from "./runner-source";
import { cleanAnswer, cleanEvent, isObject, lineOf, list, logsOf, num, warningsOf, words } from "./said";
import type { Formula } from "./tex";
import { type AnimationTheme, familiesOf, LIGHT } from "./theme";
import { watchFor } from "./watch";

/** A step of the program as it was built. */
export interface Step extends Omit<StepInfo, "at"> {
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

/** Where the frame's page comes from. The app sets one that uses its own closed scheme; elsewhere the page is written into the frame.
 * What it gives back is called when the frame ends. */
export type FrameSource = (frame: HTMLIFrameElement) => void | (() => void);
let source: FrameSource = (frame) => {
  frame.srcdoc = runnerPage();
};
export const setFrameSource = (next: FrameSource): void => {
  source = next;
};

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
  goTo(step: number, time?: number, options?: { play?: boolean; carried?: number; end?: boolean }): void;
  setHold(hold: boolean): void;
  setLoop(loop: boolean): void;
  /** Does what was done in another window. */
  send(event: AnimationEvent): void;
  pointer(move: PointerMove): void;
  /** Asks what is seen, at a moment or now. */
  ask(want: Want[], at?: Moment): Promise<Answer>;
  close(): void;
}

/** How many messages a second a frame may send, and how long it may leave a question without an answer. */
const FLOOD = 500;
const PATIENCE = 5_000;
const BUILD_PATIENCE = 20_000;
/** The most that counts of the time between two beats: while this window was busy or the computer slept, nobody was kept waiting. */
const BEAT = 1_000;

/** Whether a window lies inside another. A program can speak to the app's window past the frames around it: nothing it says that way is
 * read, but it counts. */
function within(from: MessageEventSource | null, outer: Window | null): boolean {
  let at = from as Window | null;
  for (let i = 0; i < 4 && at && outer; i++) {
    if (at === outer) return true;
    // A message port or a worker has none.
    at = at.parent === at ? null : (at.parent ?? null);
  }
  return false;
}

export function createPlayer(options: PlayerOptions): Player {
  const { holder, file } = options;
  const frame = document.createElement("iframe");
  // The seal: it may run its script and nothing else. Never add to this list.
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("title", file.settings.title);
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", "");
  frame.style.cssText = "position:absolute;left:0;top:0;border:0;background:transparent;color-scheme:normal;transform-origin:0 0";
  let state: PlayerState = { phase: "loading", step: 0, time: 0, carried: 0, playing: false, resting: true, steps: [], endless: false, web: true, controls: [], about: "", fault: null, warnings: [], logs: [], cost: 0 };
  let release: void | (() => void) = undefined;
  const inputs = { ...inputValues(file), ...options.inputs };
  let hold = options.hold !== false;
  let closed = false;
  const change = (part: Partial<PlayerState>): void => {
    state = { ...state, ...part };
    options.onState?.(state);
  };
  const post = (message: object, transfer: Transferable[] = []): void => {
    // The question whether it still answers does not count as use.
    if (!("id" in message && message.id === 0)) used = performance.now();
    if (!closed) frame.contentWindow?.postMessage(message, "*", transfer);
  };

  // --- Size ----------------------------------------------------------------------------------------------------------------------------
  // A picture of the library is laid out at its real size and is sharp by itself. A page of its own keeps the size it was written for
  // and is scaled as a whole.
  let sharp = 0;
  const fit = (): void => {
    const k = (holder.clientWidth || file.width) / file.width;
    if (state.web) Object.assign(frame.style, { width: `${file.width}px`, height: `${file.height}px`, transform: `scale(${k})` });
    else Object.assign(frame.style, { width: "100%", height: "100%", transform: "" });
    const next = Math.round(Math.min(4, Math.max(0.5, k * (window.devicePixelRatio || 1))) * 100) / 100;
    if (next !== sharp) {
      sharp = next;
      post({ type: "sharp", sharp });
    }
  };
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);

  // --- Trust, with a check -----------------------------------------------------------------------------------------------------------------
  const watch = watchFor(file.code);
  let used = performance.now();
  const fail = (fault: Fault): void => {
    if (closed || state.phase === "failed") return;
    state = { ...state, phase: "failed", playing: false, fault };
    end();
    change({});
  };
  let count = 0;
  let since = performance.now();
  const flooded = (): boolean => {
    const now = performance.now();
    if (now - since > 1000) {
      since = now;
      count = 0;
    }
    return ++count > FLOOD;
  };

  const asked = new Map<number, { done: (answer: Answer) => void; fail: (why: Error) => void }>();
  let asks = 0;
  let heard = performance.now();
  /** How long a question has been without an answer, or null when there is none. */
  let waited: number | null = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    const now = performance.now();
    if (waited !== null) waited += Math.min(BEAT, now - last);
    last = now;
    if (waited !== null && waited > (state.phase === "loading" ? BUILD_PATIENCE : PATIENCE)) {
      fail({ kind: "stuck", line: null, message: "The animation stopped answering and was ended. It may be drawing more than this computer can keep up with." });
      return;
    }
    watch.runs(state.phase === "loading" || state.playing || asked.size > 0 || now - used < 2000);
    if (state.phase === "ready" && waited === null && now - heard > 1500) {
      waited = 0;
      post({ type: "ask", id: 0, want: [] });
    }
  }, BEAT);

  const load = async (): Promise<void> => {
    const { code, unread, awaited: line } = guardedProgram(file.code);
    if (line !== null) early.push({ message: "Leave `await` out: play(...) and wait(...) put things one after another by themselves.", line });
    // Digits and Latin letters always: the library writes some words itself.
    const letters = await fontsFor(familiesOf(options.theme ?? LIGHT), `aé0${file.code}${JSON.stringify(inputs)}`);
    if (closed) return;
    const data = letters.map((f) => ({ ...f, data: f.data.slice(0) }));
    const { at, play, events } = options.start ?? {};
    fit();
    // Only now has the program something to do: the letters were this window's own work.
    waited = 0;
    post(
      {
        type: "load",
        code,
        unread,
        width: file.width,
        height: file.height,
        inputs,
        theme: options.theme ?? LIGHT,
        fonts: data,
        sharp,
        hold,
        loop: options.loop ?? file.settings.loop === true,
        seconds: file.settings.seconds,
        at,
        play: play === true,
        events: events ?? [],
      },
      data.map((f) => f.data),
    );
  };
  const formulas: Record<string, Formula | null> = {};
  const early: { message: string; line: number | null }[] = [];

  const told: Record<string, (data: Record<string, unknown>) => void> = {
    alone: () => {
      if (state.phase === "loading") most = 2;
    },
    ready: () => state.phase === "loading" && void load(),
    built: (data) => {
      const steps = list(data.steps, 60).filter(isObject).map((s): Step => ({ name: words(s.name, 120), seconds: Math.max(0, num(s.seconds)), loop: s.loop === true, auto: s.auto === true, notes: words(s.notes, 4000) }));
      const warnings = warningsOf(data.warnings);
      const controls = list(data.controls, 50).filter(isObject).map((c) => ({ name: words(c.name, 80), kind: words(c.kind, 20) }));
      state = { ...state, web: data.web === true };
      // The Tab key goes in only where there is something to use.
      frame.tabIndex = controls.length || state.web ? 0 : -1;
      fit();
      change({ phase: "ready", steps, endless: data.endless === true, controls, about: words(data.about, 2000), warnings: [...early, ...warnings], logs: logsOf(data.logs) });
    },
    state: (data) => {
      const step = Math.max(0, Math.min(state.steps.length - 1, Math.floor(num(data.step))));
      change({ step, time: num(data.time), carried: num(data.carried), playing: data.playing === true, resting: data.resting === true, cost: num(data.cost) });
    },
    error: (data) => {
      const line = lineOf(data.line);
      const stuck = data.stuck === true;
      fail({ kind: stuck ? "stuck" : "program", line, message: words(data.message, 600) || "The program stopped with a fault.", warnings: [...early, ...warningsOf(data.warnings)], logs: logsOf(data.logs) });
    },
    tex: (data) => {
      const wanted = list(data.wanted, 200).filter((t): t is string => typeof t === "string" && t.length <= 4000);
      void import("./tex").then(async ({ formula }) => {
        const found: Record<string, Formula | null> = {};
        for (const tex of wanted) formulas[tex] = found[tex] = await formula(tex);
        post({ type: "tex", found });
      });
    },
    event: (data) => {
      const event = cleanEvent(data.event);
      if (event) options.onEvent?.(event);
    },
    pointer: (data) => {
      const kind = String(data.kind);
      if (["pointerdown", "pointermove", "pointerup"].includes(kind)) options.onPointer?.({ kind, x: num(data.x), y: num(data.y), down: data.down === true });
    },
    key: (data) => {
      // Only from a frame that really has the keyboard, and never a chord: a program cannot press the app's shortcuts.
      if (typeof data.key === "string" && data.key.length <= 12 && document.activeElement === frame) options.onKey?.({ key: data.key, shift: data.shift === true });
    },
    focus: (data) => {
      // The keyboard goes back to the show, unless a field inside is being typed in.
      if (data.typing !== true && document.activeElement === frame) returnFocus();
    },
    over: () => options.onOver?.(),
    answer: (data) => {
      const wait = asked.get(num(data.id, -1));
      if (!wait) return;
      asked.delete(num(data.id));
      wait.done(cleanAnswer(data));
    },
  };
  const returnFocus = (): void => {
    frame.blur();
    const goal = holder.closest<HTMLElement>("[tabindex]");
    if (goal) goal.focus({ preventScroll: true });
    else window.focus();
  };
  const hear = (e: MessageEvent): void => {
    const direct = e.source === frame.contentWindow;
    if (closed || (!direct && !within(e.source, frame.contentWindow))) return;
    if (flooded()) return fail({ kind: "stuck", line: null, message: "The animation sent far too many messages and was ended." });
    if (!direct || !isObject(e.data) || typeof e.data.type !== "string") return;
    heard = performance.now();
    if (state.phase !== "loading" || e.data.type === "built") waited = null;
    if (Object.hasOwn(told, e.data.type)) told[e.data.type]!(e.data);
  };
  window.addEventListener("message", hear);

  /** Takes the frame away, whatever it is doing. */
  function end(): void {
    clearInterval(beat);
    watch.runs(false);
    window.removeEventListener("message", hear);
    sizes?.disconnect();
    frame.remove();
    release?.();
    for (const wait of asked.values()) wait.fail(Object.assign(new Error(state.fault?.message ?? "The animation was closed."), { fault: state.fault }));
    asked.clear();
  }

  watch.runs(true);
  // It is loaded once, or twice where the page inside has to stand in for the one around it. Once more means that the program led its
  // frame somewhere else; the page around it (`door.js`) says so for the frame inside.
  let loads = 0;
  let most = 1;
  frame.addEventListener("load", () => {
    if (++loads > most) fail({ kind: "program", line: null, message: "The animation tried to leave its place and was ended." });
  });
  release = source(frame);
  holder.appendChild(frame);
  sizes?.observe(holder);
  fit();

  const ready = () => state.phase === "ready";
  const goTo: Player["goTo"] = (step, time = 0, { play, carried, end: atEnd } = {}) => ready() && post({ type: "go", step, time, carried, end: atEnd, play });
  return {
    get state() {
      return state;
    },
    formulas,
    play: () => ready() && post({ type: "play" }),
    pause: () => ready() && post({ type: "pause" }),
    restart: () => ready() && post({ type: "again" }),
    next() {
      if (!ready() || state.step >= state.steps.length - 1) return false;
      // The clock goes on, so what swings does not jump back.
      goTo(state.step + 1, 0, { play: true, carried: state.endless ? (state.carried ?? 0) + Math.max(0, state.time - state.steps[state.step]!.seconds) : 0 });
      return true;
    },
    back() {
      if (!ready() || state.step === 0) return false;
      goTo(state.step - 1, 0, { end: true, play: state.endless });
      return true;
    },
    goTo,
    setHold(next) {
      hold = next;
      post({ type: "hold", hold });
    },
    setLoop: (loop) => post({ type: "loop", loop }),
    send: (event) => post({ type: "event", event }),
    pointer: (move) => post({ type: "pointer", ...move }),
    ask(want, at) {
      if (!ready()) return Promise.reject(Object.assign(new Error(state.fault?.message ?? "The animation is not ready."), { fault: state.fault }));
      const id = ++asks;
      waited ??= 0;
      return new Promise((done, failed) => {
        asked.set(id, { done, fail: failed });
        post({ type: "ask", id, want, ...at });
      });
    },
    close() {
      if (closed) return;
      end();
      closed = true;
      state = { ...state, phase: "closed", playing: false };
    },
  };
}

/** Waits until a player is built; fails with the program's fault. */
export function whenReady(player: Player, signal?: AbortSignal): Promise<PlayerState> {
  return new Promise((done, failed) => {
    const look = (): void => {
      const { phase, fault } = player.state;
      if (signal?.aborted || phase === "closed") failed(new DOMException("Stopped", "AbortError"));
      else if (phase === "ready") done(player.state);
      else if (phase === "failed") failed(Object.assign(new Error(fault?.message ?? "The animation failed."), { fault }));
      else setTimeout(look, 15);
    };
    look();
  });
}
