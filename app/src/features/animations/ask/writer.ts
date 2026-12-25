// Writes an animation from words: a model answers with a program, the program is run out of sight, and what is wrong with it goes back
// to the model, twice at most. The best try is what comes out. Nothing is written to the vault here.

import { type AnimationFile, type AnimationSettings, type CheckResult, drawnFrom, sayCheck, type StepInfo } from "@kasten-slides/animation";

import { modelFor } from "../../chat/prefs";
import { useChat } from "../../chat/store";
import { useWorkspace } from "../../workspace/store";
import { checkCode, fileOf } from "../draw";
import { programIn, saidBy, titleFrom } from "./parse";

/** How often the model is asked to put its own program right. */
export const MOST_ROUNDS = 2;

export interface Program {
  settings: AnimationSettings;
  code: string;
}

export interface Made extends Program {
  /** The picture it leaves in its file; null when it does not run. */
  still: string | null;
  result: CheckResult;
  /** How often the model put it right. */
  rounds: number;
}

/** What is being done now; `things` is how much is being put right. */
export interface Doing {
  doing: "writing" | "trying" | "mending";
  things: number;
}

export interface WriteOptions {
  words: string;
  /** What it is about: text of a page, which the model is told to read as data. */
  context?: string;
  /** The files `context` and `current` are from: nothing is sent when one is hidden from AI. */
  from?: string[];
  /** The animation to change. */
  current?: Program;
  /** A program a model has written already: it is tried and put right, and no first one is asked for. */
  draft?: string;
  /** How often it may be put right; 0 only tries it. */
  most?: number;
  /** The model to ask, when that is one that writes here; else the one used last. */
  model?: { provider: string | null; model: string | null };
  /** The answer so far, as it comes. */
  onText?: (text: string) => void;
  onRound?: (now: Doing) => void;
  /** The best try so far, each time there is a better one: it is there when the rest is stopped. */
  onBest?: (made: Made) => void;
  signal?: AbortSignal;
}

/** There is no model to ask. */
export class NoModel extends Error {
  constructor() {
    super("Add an AI provider in Settings first.");
  }
}

export const isStopped = (err: unknown): boolean => err instanceof DOMException && err.name === "AbortError";
const stopped = () => new DOMException("Stopped", "AbortError");

/** `work`, given up as soon as `signal` says so, whatever the work itself does about it. */
function until<T>(work: Promise<T>, signal: AbortSignal | undefined, stop?: () => void): Promise<T> {
  if (!signal) return work;
  return new Promise((done, fail) => {
    const end = () => {
      stop?.();
      fail(stopped());
    };
    if (signal.aborted) end();
    else signal.addEventListener("abort", end, { once: true });
    work.then(done, fail).finally(() => signal.removeEventListener("abort", end));
  });
}

let asks = 0;

/** One answer of the model. */
async function ask(o: WriteOptions, parts: { program?: string; inputs?: string; check?: string }): Promise<string> {
  const chat = useChat.getState();
  if (chat.providers === null) await until(chat.loadProviders(), o.signal);
  const model = modelFor(o.model ?? { provider: null, model: null }, useChat.getState().providers);
  if (!model) throw new NoModel();
  if (o.signal?.aborted) throw stopped();
  const client = chat.ensure();
  const id = `animation-${Date.now().toString(36)}-${++asks}`;
  let text = "";
  const writing = client.write({ id, ...model, action: "animate", instruction: o.words, title: "", selection: o.context ?? "", from: o.from ?? (o.context ? [""] : []), before: "", after: "", ...parts }, (piece) => {
    text += piece;
    if (!o.signal?.aborted) o.onText?.(text);
  });
  // A model that could not be told to stop only answers to nobody.
  const written = await until(writing, o.signal, () => void client.stopWrite(id).catch(() => {}));
  if (written.stopped) throw stopped();
  // The one thing the backend notes on an answer is that it reached its length limit.
  return programIn(written.text, Boolean(written.note));
}

/** The inputs of an animation in words: their names, their kinds and how a table begins. */
export function inputsInWords(settings: AnimationSettings): string {
  return (settings.inputs ?? [])
    .map(({ name, kind, value, asset }) => {
      const begin = value === undefined ? (asset ? "a file" : "") : kind === "table" ? `begins\n${value.split("\n").slice(0, 4).join("\n")}` : value.slice(0, 200);
      return `${name} (${kind})${begin ? `: ${begin}` : ""}`;
    })
    .join("\n");
}

/** The settings a new program goes with. A name or a description the person gave stays, unless the program now says another. */
function settingsFor(code: string, o: WriteOptions): AnimationSettings {
  const now = saidBy(code);
  if (!o.current) return { title: now.title ?? titleFrom(o.words), ...(now.description && { description: now.description }), start: "auto" };
  const { settings } = o.current;
  const before = saidBy(o.current.code);
  return {
    ...settings,
    ...(now.title && now.title !== before.title && { title: now.title }),
    ...(now.description && (now.description !== before.description || !settings.description) && { description: now.description }),
  };
}

const stepsWithTimes = (steps: CheckResult["steps"]): StepInfo[] => {
  let at = 0;
  return steps.map(({ name, seconds, notes }) => {
    const step = { name, at: Math.round(at * 1000) / 1000, seconds: Math.round(seconds * 1000) / 1000, ...(notes && { notes }) };
    at += seconds;
    return step;
  });
};

/** Runs a program and gives it with what its file keeps of that. */
async function tried(code: string, o: WriteOptions, rounds: number): Promise<Made> {
  const { client } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  const settings = settingsFor(code, o);
  const file: AnimationFile = fileOf(settings, code);
  const result = await until(checkCode(client, file, o.signal), o.signal);
  const { still } = result;
  if (!still) return { settings, code, still: null, result, rounds };
  return {
    settings: {
      ...settings,
      ...(!settings.description && result.description && { description: result.description }),
      steps: stepsWithTimes(result.steps),
      still: { of: await drawnFrom(file), step: still.step, time: Math.round(still.time * 1000) / 1000 },
    },
    code,
    still: still.svg,
    result,
    rounds,
  };
}

/** How many things are to be put right. */
export const leftIn = ({ error, warnings }: Pick<CheckResult, "error" | "warnings">): number => (error ? 1 : 0) + warnings.length;

/** Whether `next` is a better try than `best`: one that runs beats one that does not, then fewer remarks. Of two that do not run the
 * newer one is taken, so that the model does not get the same mistake back twice. */
export function isBetter(next: CheckResult, best: CheckResult): boolean {
  if (next.error || best.error) return Boolean(best.error);
  return next.warnings.length < best.warnings.length;
}

/** Writes an animation, or changes `current`, as the words ask. Rejects with an `AbortError` when it is stopped. */
export async function writeProgram(o: WriteOptions): Promise<Made> {
  const inputs = o.current ? inputsInWords(o.current.settings) : "";
  const given = inputs ? { inputs } : {};
  if (o.signal?.aborted) throw stopped();
  let code = o.draft;
  if (code === undefined) {
    o.onRound?.({ doing: "writing", things: 0 });
    code = await ask(o, { ...given, ...(o.current && { program: o.current.code }) });
  }
  o.onRound?.({ doing: "trying", things: 0 });
  let best = await tried(code, o, 0);
  o.onBest?.(best);
  for (let round = 1; round <= (o.most ?? MOST_ROUNDS) && !best.result.ok; round++) {
    const things = leftIn(best.result);
    o.onRound?.({ doing: "mending", things });
    try {
      code = await ask(o, { ...given, program: best.code, check: sayCheck(best.result) });
      const next = await tried(code, o, round);
      if (isBetter(next.result, best.result)) {
        best = next;
        o.onBest?.(best);
      }
    } catch (err) {
      if (isStopped(err) || o.signal?.aborted) throw stopped();
      // There is a program: one that could not be put right is still shown, with what is left to do.
      break;
    }
  }
  return best;
}

/** What is being done, in a word or two for the line that says so. */
const NUMBERS = ["", "one thing", "two things", "three things", "four things", "five things"];
export const inWords = ({ doing, things }: Doing): string => (doing === "writing" ? "Writing" : doing === "trying" ? "Trying it" : `Putting ${NUMBERS[things] ?? `${things} things`} right`);
