// Runs one animation in a sealed frame and speaks with it. The frame is its own closed place: it may run its script and nothing else,
// reaches no page, no file and no network, and is given only the program, its inputs, the colours and the letters. Everything it says
// is checked before it is believed; one that floods the window with messages or stops answering is taken away.

import { type AnimationFile, type StepInfo } from "./file";
import { guardLoops, withoutAwait } from "./guard";
import { runnerPage } from "./runner-source";
import type { Formula } from "./tex";
import { type AnimationTheme, LIGHT } from "./theme";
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

/** Where the frame's page comes from. The app sets one that uses its own closed scheme; elsewhere the page is written into the frame. */
export type FrameSource = (frame: HTMLIFrameElement) => void;
let source: FrameSource = (frame) => {
  frame.srcdoc = runnerPage();
};
export const setFrameSource = (next: FrameSource): void => {
  source = next;
};

/** A font the frame needs and has no way to fetch. */
export interface FrameFont {
  family: string;
  weight: string;
  style?: string;
  /** The signs it has, as CSS writes them, when a family is split over files. */
  range?: string;
  data: ArrayBuffer;
}
const none = Promise.resolve<FrameFont[]>([]);
let fonts: () => Promise<FrameFont[]> = () => none;
/** Tells the frames which fonts to use; the app gives its own letters. */
export const setFrameFonts = (load: () => Promise<FrameFont[]>): void => {
  let once: Promise<FrameFont[]> | null = null;
  fonts = () => (once ??= load().catch(() => []));
};

export const frameFonts = (): Promise<FrameFont[]> => fonts();

export interface PlayerOptions {
  /** Where the frame is put. It fills this element. */
  holder: HTMLElement;
  file: Pick<AnimationFile, "code" | "settings" | "width" | "height">;
  /** The inputs' values; the ones that are files of the vault are read by whoever has it. */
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

const num = (v: unknown, usual = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : usual);
const words = (v: unknown, most: number): string => (typeof v === "string" ? v.slice(0, most) : "");
const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const lineOf = (v: unknown): number | null => (typeof v === "number" && v > 0 && v < 1e6 ? Math.floor(v) : null);

/** An event as another window may be given it: small, and only of plain values. */
export function cleanEvent(v: unknown): AnimationEvent | null {
  if (!isObject(v) || typeof v.on !== "string" || !/^t\d{1,5}$/.test(v.on) || !["set", "click", "hover"].includes(String(v.kind))) return null;
  const plain = (x: unknown): boolean => x === undefined || x === null || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 2000);
  if (!plain(v.value) && !(Array.isArray(v.value) && v.value.length <= 8 && v.value.every(plain))) return null;
  return { on: v.on, kind: String(v.kind), ...(v.value !== undefined && { value: v.value }), ...(v.held === true && { held: true }), at: num(v.at) };
}

/** How many messages a second a frame may send, and how long it may leave a question without an answer. */
const FLOOD = 500;
const PATIENCE = 5_000;
const BUILD_PATIENCE = 12_000;
/** The most a still may hold. */
const STILL = 12_000_000;

export function createPlayer(options: PlayerOptions): Player {
  const { holder, file } = options;
  const frame = document.createElement("iframe");
  // The seal: it may run its script and nothing else. Never add to this list.
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("title", file.settings.title);
  frame.setAttribute("referrerpolicy", "no-referrer");
  frame.setAttribute("allow", "");
  frame.style.cssText = "position:absolute;left:0;top:0;border:0;background:transparent;color-scheme:normal;transform-origin:0 0";
  let state: PlayerState = { phase: "loading", step: 0, time: 0, carried: 0, playing: false, resting: true, steps: [], endless: false, web: true, controls: [], fault: null, warnings: [], logs: [], cost: 0 };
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
    end();
    change({ phase: "failed", playing: false, fault });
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
  let waitingSince: number | null = performance.now();
  const beat = setInterval(() => {
    const now = performance.now();
    if (waitingSince !== null && now - waitingSince > (state.phase === "loading" ? BUILD_PATIENCE : PATIENCE)) {
      fail({ kind: "stuck", line: null, message: "The animation stopped answering and was ended. It may be drawing more than this computer can keep up with." });
      return;
    }
    watch.runs(state.phase === "loading" || state.playing || asked.size > 0 || now - used < 2000);
    if (state.phase === "ready" && waitingSince === null && now - heard > 1500) {
      waitingSince = now;
      post({ type: "ask", id: 0, want: [] });
    }
  }, 1000);

  const load = async (): Promise<void> => {
    const { code, line } = withoutAwait(file.code);
    if (line !== null) early.push({ message: "Leave `await` out: play(...) and wait(...) put things one after another by themselves.", line });
    const letters = await fonts();
    if (closed) return;
    const data = letters.map((f) => ({ ...f, data: f.data.slice(0) }));
    const { at, play, events } = options.start ?? {};
    fit();
    post(
      {
        type: "load",
        code: guardLoops(code).code,
        width: file.width,
        height: file.height,
        inputs: options.inputs ?? {},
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
  const early: { message: string; line: number | null }[] = [];

  const told: Record<string, (data: Record<string, unknown>) => void> = {
    ready: () => state.phase === "loading" && void load(),
    built: (data) => {
      const steps = list(data.steps, 60).filter(isObject).map((s): Step => ({ name: words(s.name, 120), seconds: Math.max(0, num(s.seconds)), loop: s.loop === true, auto: s.auto === true, notes: words(s.notes, 4000) }));
      const warnings = list(data.warnings, 40).filter(isObject).map((w) => ({ message: words(w.message, 600), line: lineOf(w.line) }));
      const controls = list(data.controls, 50).filter(isObject).map((c) => ({ name: words(c.name, 80), kind: words(c.kind, 20) }));
      state = { ...state, web: data.web === true };
      fit();
      change({ phase: "ready", steps, endless: data.endless === true, controls, warnings: [...early, ...warnings], logs: list(data.logs, 50).map((l) => words(l, 300)) });
    },
    state: (data) => {
      const step = Math.max(0, Math.min(state.steps.length - 1, Math.floor(num(data.step))));
      change({ step, time: num(data.time), carried: num(data.carried), playing: data.playing === true, resting: data.resting === true, cost: num(data.cost) });
    },
    error: (data) => {
      const line = lineOf(data.line);
      const stuck = data.stuck === true;
      fail({ kind: stuck ? "stuck" : "program", line, message: words(data.message, 600) || "The program stopped with a fault." });
    },
    tex: (data) => {
      const wanted = list(data.wanted, 200).filter((t): t is string => typeof t === "string" && t.length <= 4000);
      void import("./tex").then(async ({ formula }) => {
        const found: Record<string, Formula | null> = {};
        for (const tex of wanted) found[tex] = await formula(tex);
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
      const answer: Answer = { step: num(data.step), time: num(data.time) };
      if (typeof data.svg === "string" && data.svg.length <= STILL) Object.assign(answer, { svg: data.svg, plain: data.plain === true });
      if (typeof data.mark === "string") answer.mark = data.mark.slice(0, 40);
      if (typeof data.again === "string") answer.again = data.again.slice(0, 40);
      if (Array.isArray(data.events)) answer.events = data.events.slice(-2000).map(cleanEvent).filter((e): e is AnimationEvent => e !== null);
      if (isObject(data.report)) {
        const box = (v: unknown): [number, number, number, number] => [0, 1, 2, 3].map((i) => num(Array.isArray(v) ? v[i] : 0)) as [number, number, number, number];
        answer.report = {
          seen: num(data.report.seen),
          cost: num(data.report.cost),
          out: list(data.report.out, 20).filter(isObject).map((o) => ({ name: words(o.name, 60), line: lineOf(o.line) })),
          words: list(data.report.words, 400).filter(isObject).map((w) => ({ text: words(w.text, 60), box: box(w.box), size: num(w.size), solid: num(w.solid, 1), lines: num(w.lines, 1), line: lineOf(w.line), weight: num(w.weight, 400), contrast: num(w.contrast, 21) })),
        };
      }
      wait.done(answer);
    },
  };
  const returnFocus = (): void => {
    frame.blur();
    const goal = holder.closest<HTMLElement>("[tabindex]");
    if (goal) goal.focus({ preventScroll: true });
    else window.focus();
  };
  const hear = (e: MessageEvent): void => {
    if (closed || e.source !== frame.contentWindow || !isObject(e.data) || typeof e.data.type !== "string") return;
    if (flooded()) return fail({ kind: "stuck", line: null, message: "The animation sent far too many messages and was ended." });
    heard = performance.now();
    waitingSince = state.phase === "loading" && e.data.type !== "built" ? waitingSince : null;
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
    for (const wait of asked.values()) wait.fail(new Error(state.fault?.message ?? "The animation was closed."));
    asked.clear();
  }

  watch.runs(true);
  source(frame);
  holder.appendChild(frame);
  sizes?.observe(holder);
  fit();

  const ready = () => state.phase === "ready";
  const goTo: Player["goTo"] = (step, time = 0, { play, carried, end: atEnd } = {}) => ready() && post({ type: "go", step, time, carried, end: atEnd, play });
  return {
    get state() {
      return state;
    },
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
      if (!ready()) return Promise.reject(new Error(state.fault?.message ?? "The animation is not ready."));
      const id = ++asks;
      waitingSince ??= performance.now();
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
