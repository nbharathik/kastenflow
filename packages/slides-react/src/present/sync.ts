// The link between the audience's window and the presenter's. Each window says where it is whenever that changes,
// and moves to where the other says; so either can drive, and nothing decides which is in charge. What travels
// is reveal.js's own state (`getState()` and `setState()`), the deck once when the presenter's window asks for it,
// and a word when a window closes. The desktop app passes on only the kinds it knows (`KINDS` in app/src-tauri/src/presenter.rs): a kind
// added here is added there too, and a test there fails until it is.

import type { Deck, Slide } from "@kasten-slides/wasm";

import type { AnimationWord, Unread } from "./animation/channel.ts";
import type { VoiceAsk, VoiceNow } from "../voice/talk-voice.ts";
import type { DeckPatch } from "./deck-patch.ts";
import { type NotePageWord, readNotePage } from "./note-page.ts";
import { type InkEvent, type LaserAt, readInk, readPointer } from "./ink/model.ts";
import { type MediaEvent, readMedia } from "./media.ts";
import type { RevealState } from "./plan.ts";
import { type ShowLook, readLook } from "./show-look.ts";

export type PresentMessage =
  /** The deck was edited while the show runs: what changed since the deck the presenter's window has (`since` names the talk). */
  | { type: "edit"; since: number; patch: DeckPatch }
  /** A video played, paused or sought in one window: the same video in the other follows. */
  | { type: "media"; media: MediaEvent }
  /** Where the laser is on the slide (fractions of its width and height), or null when it is off. */
  | { type: "pointer"; at: LaserAt | null }
  /** The presenter's mouse is here on the slide, or has left it: the show draws a pointer there. */
  | { type: "cursor"; at: LaserAt | null }
  /** The presenter clicked the slide: the show clicks the same place. */
  | { type: "click"; at: LaserAt }
  /** A picture of the slide is shown large (its element's id), or was put away (null): the other window does the same. */
  | { type: "zoom"; element: string | null }
  /** A living animation: what was done in it, where it stands, or a file of one that the presenter's window asks for. */
  | { type: "animation"; word: AnimationWord | Unread }
  /** A part of the slide is shown larger round this place, or all of it again (null): the other window does the same. */
  | { type: "magnify"; at: LaserAt | null }
  /** A question from the audience, with the slide it was asked at, for the show to keep; without `text`, the show asks the presenter's window to open its line for one. */
  | { type: "question"; text?: string; slide?: string | null }
  /** A page that the notes link to: the presenter's window asks for it, and the show answers with its words. */
  | { type: "page"; page: NotePageWord }
  /** Something was drawn, taken back or cleared. */
  | { type: "ink"; ink: InkEvent }
  /** The presenter's window has opened and wants the deck. */
  | { type: "hello" }
  /** The deck as the audience sees it, the addresses of its pictures, and where the audience is. `since` is when the presentation began (milliseconds), `maths` the person's own maths commands. */
  | { type: "deck"; deck: Deck; images: Record<string, string>; state: RevealState; since: number; maths?: string }
  | { type: "state"; state: RevealState }
  /** The talk was started as a rehearsal: the presenter's view starts timing it. Said again with every deck, so a window that opens late hears it. */
  | { type: "rehearse" }
  /** Something for the person presenting to know (a picture that is missing), which is not to stand in front of the audience. */
  | { type: "note"; text: string }
  /** The show is alive: said every couple of seconds, so the presenter's window can tell a show that went away without a word. */
  | { type: "beat" }
  /** The presenter's window asks for the show to end. */
  | { type: "end" }
  /** The presenter's window asks for the show to change screens: `swap`, or the label of the display to go to. */
  | { type: "screen"; target: string }
  /** The presenter's toolbar asks for a setting of the show, for this showing only (never saved into the deck). */
  | { type: "look"; look: ShowLook }
  /** The voice in a rehearsal: what the presenter's window asks of the recording, or how the show says it stands. The sound is never sent. */
  | { type: "voice"; ask?: VoiceAsk; now?: VoiceNow }
  /** What joins the windows (the desktop app's core) says that a message for this one was too large to pass on: the deck will not come. */
  | { type: "toolarge" }
  | { type: "bye" };

export interface PresentSync {
  post(message: PresentMessage): void;
  /** Listens for what the other window says; returns how to stop. */
  subscribe(listener: (message: PresentMessage) => void): () => void;
  close(): void;
  /** Brings the presenter's window to the front, for the show: it may be behind it, or have been put away. False when it is gone. Left out where it cannot be done. */
  front?(): boolean | Promise<boolean>;
}

const VOICE_ASKS: readonly VoiceAsk[] = ["on", "off", "again", "afresh", "pause", "resume"];

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A message from the other window, or null when what came is not one (a window can be sent anything by a page of the same address). */
export function readMessage(data: unknown): PresentMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const message = data as Record<string, unknown>;
  switch (message.type) {
    case "hello":
    case "rehearse":
    case "beat":
    case "end":
    case "toolarge":
    case "bye":
      return { type: message.type };
    case "screen":
      return typeof message.target === "string" && message.target !== "" ? { type: "screen", target: message.target } : null;
    case "note":
      return typeof message.text === "string" && message.text !== "" ? { type: "note", text: message.text } : null;
    case "look": {
      const look = readLook(message.look);
      return look ? { type: "look", look } : null;
    }
    case "state": {
      const state = readState(message.state);
      return state ? { type: "state", state } : null;
    }
    case "media": {
      const media = readMedia(message.media);
      return media ? { type: "media", media } : null;
    }
    // What it says is read where it is used (`createAnimationLink`): that comes with the first deck that has an animation.
    case "animation":
      return { type: "animation", word: { unread: message.word } };
    case "page": {
      const page = readNotePage(message.page);
      return page ? { type: "page", page } : null;
    }
    case "ink": {
      const ink = readInk(message.ink);
      return ink ? { type: "ink", ink } : null;
    }
    case "question": {
      if (message.text === undefined) return { type: "question" };
      if (typeof message.text !== "string" || message.text.trim() === "") return null;
      return { type: "question", text: message.text, slide: typeof message.slide === "string" ? message.slide : null };
    }
    case "voice": {
      const ask = VOICE_ASKS.find((one) => one === message.ask);
      if (ask) return { type: "voice", ask };
      const now = message.now as Record<string, unknown> | null | undefined;
      if (typeof now !== "object" || now === null || typeof now.on !== "boolean") return null;
      const level = isNumber(now.level) ? Math.min(1, Math.max(0, now.level)) : 0;
      return { type: "voice", now: { on: now.on, recording: now.recording === true, level, ...(typeof now.problem === "string" ? { problem: now.problem } : {}) } };
    }
    case "pointer":
    case "magnify":
    case "cursor": {
      const at = readPointer(message.at);
      return at === undefined ? null : { type: message.type, at };
    }
    case "zoom":
      return message.element === null || (typeof message.element === "string" && message.element !== "") ? { type: "zoom", element: message.element } : null;
    case "click": {
      const at = readPointer(message.at);
      return at ? { type: "click", at } : null;
    }
    case "edit": {
      const patch = readPatch(message.patch);
      return patch && isNumber(message.since) ? { type: "edit", since: message.since, patch } : null;
    }
    case "deck": {
      const state = readState(message.state);
      const deck = message.deck as Deck | undefined;
      if (!state || !deck || !Array.isArray(deck.slides) || typeof message.images !== "object" || message.images === null || !isNumber(message.since)) return null;
      return { type: "deck", deck, images: message.images as Record<string, string>, state, since: message.since, ...(typeof message.maths === "string" ? { maths: message.maths } : {}) };
    }
    default:
      return null;
  }
}

function readPatch(value: unknown): DeckPatch | null {
  if (typeof value !== "object" || value === null) return null;
  const patch = value as Record<string, unknown>;
  if (!Array.isArray(patch.order) || !patch.order.every((id) => typeof id === "string")) return null;
  if (!Array.isArray(patch.slides) || !patch.slides.every((slide) => typeof slide === "object" && slide !== null && typeof (slide as Slide).id === "string")) return null;
  const head = patch.head;
  const images = patch.images;
  if (head !== undefined && (typeof head !== "object" || head === null)) return null;
  if (images !== undefined && (typeof images !== "object" || images === null)) return null;
  return {
    order: patch.order as string[],
    slides: patch.slides as Slide[],
    ...(head ? { head: head as NonNullable<DeckPatch["head"]> } : {}),
    ...(images ? { images: images as Record<string, string> } : {}),
  };
}

function readState(value: unknown): RevealState | null {
  if (typeof value !== "object" || value === null) return null;
  const state = value as Record<string, unknown>;
  if (!isNumber(state.indexh) || !isNumber(state.indexv)) return null;
  return {
    indexh: state.indexh,
    indexv: state.indexv,
    ...(isNumber(state.indexf) ? { indexf: state.indexf } : {}),
    ...(typeof state.paused === "boolean" ? { paused: state.paused } : {}),
    ...(typeof state.white === "boolean" ? { white: state.white } : {}),
    ...(typeof state.ended === "boolean" ? { ended: state.ended } : {}),
    ...(typeof state.overview === "boolean" ? { overview: state.overview } : {}),
  };
}

/** Two ends of a link inside one page, for tests. What one posts the other hears (after the current task, as a window would). */
export function memorySyncPair(): [PresentSync, PresentSync] {
  const listeners: [Set<(m: PresentMessage) => void>, Set<(m: PresentMessage) => void>] = [new Set(), new Set()];
  const end = (mine: 0 | 1): PresentSync => ({
    post(message) {
      const copy = readMessage(structuredClone(message));
      if (copy) queueMicrotask(() => listeners[mine === 0 ? 1 : 0].forEach((listener) => listener(copy)));
    },
    subscribe(listener) {
      listeners[mine].add(listener);
      return () => void listeners[mine].delete(listener);
    },
    close: () => listeners[mine].clear(),
  });
  return [end(0), end(1)];
}
