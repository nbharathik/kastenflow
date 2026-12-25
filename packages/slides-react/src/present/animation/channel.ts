// What the living animations of a show talk through. Each window plays its own copy of an animation: both are taken along by the slide's
// steps, and what a person does inside one is done in the other. The audience's window keeps the time and says where it is; the
// presenter's only follows that, so the two never correct each other in a circle. The presenter's window has no host, so the files come to
// it from the show. An animation is known by its slide and its element, as a video is (`mediaKey`).

import type { Told } from "@kasten-slides/animation";

import type { AnimationHost, OpenedAnimation } from "../../editor/animation-host.ts";

/** Everything needed to stand where another view stands: the moment, whether it plays, and what a person did inside. */
export interface Stand {
  at?: { step: number; time: number; carried?: number };
  play?: boolean;
  events?: unknown[];
}

export type AnimationWord =
  /** What an animation did (`lead` of the animation package made it), at this step of its slide. What `told` holds is read by `follow`. */
  | { kind: "told"; key: string; step: number; told: Told }
  /** The animations of this slide begin again. */
  | { kind: "again"; slide: string }
  /** Somebody pressed Play on one that does not start by itself. */
  | { kind: "play"; key: string }
  /** The presenter's window has just made this one: where does the show stand? And the answer. */
  | { kind: "where"; key: string }
  | { kind: "stands"; key: string; step: number; stand: Stand }
  /** The presenter's window asks for a file, and the answer: null when it cannot be opened. */
  | { kind: "want"; path: string }
  | { kind: "file"; path: string; file: OpenedAnimation | null };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isName = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= 1000;
const isStep = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

function readFile(value: unknown): OpenedAnimation | null {
  if (!isObject(value) || typeof value.text !== "string" || !isObject(value.inputs) || !Object.values(value.inputs).every((text) => typeof text === "string")) return null;
  return { text: value.text, inputs: value.inputs as Record<string, string>, known: value.known === true, hash: typeof value.hash === "string" ? value.hash : "" };
}

function readStand(value: unknown): Stand | null {
  if (!isObject(value)) return null;
  const { at, events } = value;
  if (at !== undefined && !(isObject(at) && isStep(at.step) && isTime(at.time))) return null;
  const moment = isObject(at) ? { step: at.step as number, time: at.time as number, ...(isTime(at.carried) ? { carried: at.carried } : {}) } : undefined;
  return { ...(moment ? { at: moment } : {}), play: value.play === true, ...(Array.isArray(events) ? { events: events.slice(-2000) } : {}) };
}

/** A word from the other window, or null when what came is not one. */
export function readAnimationWord(value: unknown): AnimationWord | null {
  if (!isObject(value)) return null;
  const { kind, key, step, slide, path } = value;
  switch (kind) {
    case "told":
      return isName(key) && isStep(step) && isObject(value.told) ? { kind, key, step, told: value.told as unknown as Told } : null;
    case "again":
      return isName(slide) ? { kind, slide } : null;
    case "play":
    case "where":
      return isName(key) ? { kind, key } : null;
    case "stands": {
      const stand = readStand(value.stand);
      return isName(key) && isStep(step) && stand ? { kind, key, step, stand } : null;
    }
    case "want":
      return isName(path) ? { kind, path } : null;
    case "file":
      return isName(path) ? { kind, path, file: value.file === null ? null : readFile(value.file) } : null;
    default:
      return null;
  }
}

/** Where an animation was when its slide was left, and at which step of the slide. */
export interface Place extends Stand {
  slideStep: number;
}

export interface AnimationChannel {
  /** This window keeps the time: the audience's. */
  leads: boolean;
  /** The file, once for the whole show; null when it cannot be opened (its still stands). */
  open(path: string): Promise<OpenedAnimation | null>;
  /** Somebody pressed Play on a program nobody had allowed. */
  allow(path: string): void;
  /** Where each animation of the show was left. */
  places: Map<string, Place>;
  /** The animations somebody pressed Play on, of those that do not start by themselves. */
  pressed: Set<string>;
  send(word: AnimationWord): void;
  /** Hears what the other window says, `again` of this one, and a file that changed (as `file`). */
  subscribe(listener: (word: AnimationWord) => void): () => void;
  /** An animation cannot be shown alive: said to the person presenting, once for each. */
  trouble(key: string, words: string): void;
}

/** A word as it came from the other window: nobody has looked at it yet. */
export interface Unread {
  unread: unknown;
}

export interface AnimationLink {
  channel: AnimationChannel;
  /** The other window said something; what is not a word of this list is nothing. */
  receive(word: AnimationWord | Unread): void;
  /** The animations of a slide begin again, in both windows. */
  again(slide: string): void;
  /** What is written in a file, for its still. Fails when it cannot be opened. */
  text(path: string): Promise<string>;
  /** Lets go of the host. */
  close(): void;
}

export interface AnimationLinkOptions {
  post(word: AnimationWord): void;
  /** What the show opens files with. Left out, this is the presenter's window, which asks the show. */
  host?: AnimationHost | undefined;
  leads: boolean;
  onTrouble?: ((words: string) => void) | undefined;
}

/** How long the presenter's window waits for a file before it shows the still. */
const FILE_WAIT_MS = 8000;

export function createAnimationLink({ post, host, leads, onTrouble }: AnimationLinkOptions): AnimationLink {
  const listeners = new Set<(word: AnimationWord) => void>();
  const files = new Map<string, Promise<OpenedAnimation | null>>();
  const answers = new Map<string, (file: OpenedAnimation | null) => void>();
  const said = new Set<string>();
  const tell = (word: AnimationWord): void => {
    for (const listener of [...listeners]) listener(word);
  };

  const ask = (path: string): Promise<OpenedAnimation | null> =>
    new Promise((done) => {
      const timer = setTimeout(() => {
        // Asked for again the next time.
        files.delete(path);
        answers.delete(path);
        done(null);
      }, FILE_WAIT_MS);
      answers.set(path, (file) => {
        clearTimeout(timer);
        answers.delete(path);
        done(file);
      });
      post({ kind: "want", path });
    });
  const open = (path: string): Promise<OpenedAnimation | null> => {
    let file = files.get(path);
    if (!file) {
      // The still stands for one that cannot be opened, and the check before a talk names it.
      file = !leads ? ask(path) : host ? host.open(path).catch(() => null) : Promise.resolve(null);
      files.set(path, file);
    }
    return file;
  };
  const renew = async (path: string): Promise<void> => {
    files.delete(path);
    const file = await open(path);
    const word: AnimationWord = { kind: "file", path, file };
    tell(word);
    post(word);
  };
  const unwatch = leads ? host?.watch?.((paths) => paths.filter((path) => files.has(path)).forEach((path) => void renew(path))) : undefined;

  const channel: AnimationChannel = {
    leads,
    open,
    allow(path) {
      const file = files.get(path);
      if (file) files.set(path, file.then((one) => one && { ...one, known: true }));
      // Not kept: it is asked again in the next show.
      void file?.then((one) => one && host?.allow(path, one.hash)).catch(() => {});
    },
    places: new Map(),
    pressed: new Set(),
    send: post,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    trouble(key, words) {
      if (said.has(key)) return;
      said.add(key);
      onTrouble?.(words);
    },
  };
  return {
    channel,
    receive(came) {
      const word = "unread" in came ? readAnimationWord(came.unread) : came;
      if (!word) return;
      if (word.kind === "want") {
        if (leads) void open(word.path).then((file) => post({ kind: "file", path: word.path, file }));
      } else if (word.kind === "file") {
        if (leads) return;
        const waits = answers.get(word.path);
        files.set(word.path, Promise.resolve(word.file));
        if (waits) waits(word.file);
        else tell(word);
      } else {
        if (word.kind === "play") channel.pressed.add(word.key);
        tell(word);
      }
    },
    again(slide) {
      const word: AnimationWord = { kind: "again", slide };
      tell(word);
      post(word);
    },
    text: (path) => open(path).then((file) => file?.text ?? Promise.reject(new Error("The show has no such file."))),
    close: () => unwatch?.(),
  };
}
