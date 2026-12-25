// When a look is tried and when the old one is put back. One for each editor, shared by every list of looks, so that going from one list
// to the next is like going from one card to the next.

import type { Deck } from "@kasten-slides/wasm";

import type { EditorSession } from "../session/session.ts";
import { Draft, type Look } from "./draft.ts";
import { tryingOf } from "./tried.ts";

/** How long the pointer rests on the first look before it is tried: passing over a list on the way elsewhere tries nothing. */
export const REST_MS = 120;
/** How long the look stays after the pointer left the list: a gap between two lists is crossed in less. */
export const LEAVE_MS = 140;

/** What makes the look of an option; null for the one in use. It is asked only when the look is to be shown. */
type Make = () => Look | null;
type Point = { clientX: number; clientY: number };

export class Trier {
  private readonly session: EditorSession;
  private readonly draft: Draft;
  private readonly holders = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private unfollow: () => void = () => {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The list whose look is tried, or waits to be; null when nothing is. */
  private owner: string | null = null;
  /** A look is shown now (or the slide's own, for the option in use), so the next one comes at once. */
  private looking = false;
  private from: { deck: Deck; slideId: string } | null = null;
  private byKey = false;
  private walking = false;
  private pointer: Point | null = null;
  /** Where the pointer was when the deck changed under it: a look picked there, and the list drew other options in its place. */
  private rested: Point | null = null;
  private said: { owner: string; text: string } | null = null;

  constructor(session: EditorSession) {
    this.session = session;
    this.draft = new Draft(session);
  }

  /** A list is on screen. Returns what to call when it goes, which puts back what it was trying. */
  hold(owner: string): () => void {
    this.holders.add(owner);
    if (this.holders.size === 1) this.unfollow = this.session.subscribe(this.follow);
    return () => {
      this.holders.delete(owner);
      this.stop(owner);
      if (this.holders.size > 0) return;
      this.unfollow();
      this.draft.dispose();
    };
  }

  /** The pointer is on an option. */
  point(owner: string, make: Make, at: Point): void {
    // The arrows scrolled the list under a pointer that did not move: the keys still lead.
    if (this.byKey && this.looking && this.pointer?.clientX === at.clientX && this.pointer.clientY === at.clientY) return;
    // Another option came under a pointer that did not move: what was picked is what the slide shows.
    if (this.rested && at.clientX === this.rested.clientX && at.clientY === this.rested.clientY) return;
    this.rested = null;
    this.moved(at);
    if (!this.begin(owner)) return;
    if (this.looking) return this.show(make, false);
    this.draft.warm();
    this.timer = setTimeout(() => this.show(make, false), REST_MS);
  }

  /** Where the pointer is over a list. */
  moved({ clientX, clientY }: Point): void {
    this.pointer = { clientX, clientY };
  }

  /** The focus came to an option: only an arrow (or Home, End) tries it, never Tab or a press. */
  reach(owner: string, make: Make): void {
    if (this.walking && this.begin(owner)) this.show(make, true);
  }

  /** Runs what moves the focus on a key; an option it reaches is tried. */
  walk(move: () => void): void {
    this.walking = true;
    try {
      move();
    } finally {
      this.walking = false;
    }
  }

  /** The pointer left the list. */
  leave(owner: string): void {
    if (this.owner !== owner) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(), this.looking ? LEAVE_MS : 0);
  }

  /** Puts the old look back (only when `owner` is the list trying, if it is given). */
  stop(owner?: string): void {
    if (this.owner === null || (owner !== undefined && owner !== this.owner)) return;
    clearTimeout(this.timer);
    this.owner = null;
    this.looking = false;
    this.byKey = false;
    this.from = null;
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("blur", this.onWindowBlur);
    tryingOf(this.session).set(null);
    this.say(null);
  }

  /** What a screen reader is told in this list; nothing while the pointer leads. */
  saidIn = (owner: string): string => (this.said?.owner === owner ? this.said.text : "");

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private begin(owner: string): boolean {
    clearTimeout(this.timer);
    // The words of an open text box are on the slide: nothing is drawn over them.
    if (this.session.ended || this.session.state.editing !== null) {
      this.stop();
      return false;
    }
    if (this.owner === null) {
      window.addEventListener("keydown", this.onKey, true);
      window.addEventListener("blur", this.onWindowBlur);
    }
    this.owner = owner;
    this.from = { deck: this.session.deck, slideId: this.session.state.slideId };
    return true;
  }

  private show(make: Make, byKey: boolean): void {
    const look = make();
    this.looking = true;
    this.byKey = byKey;
    tryingOf(this.session).set(look && this.draft.of(look));
    this.say(byKey && look && this.owner !== null ? { owner: this.owner, text: `Trying ${look.name}` } : null);
  }

  private say(said: { owner: string; text: string } | null): void {
    if (said === this.said) return;
    this.said = said;
    for (const listener of [...this.listeners]) listener();
  }

  /** The deck changed (a look was picked, an undo, the file), another slide is shown or a text box was opened. */
  private follow = (): void => {
    const { deck, slideId, editing } = this.session.state;
    if (this.from && deck !== this.from.deck) this.rested = this.pointer;
    if (this.from && (deck !== this.from.deck || slideId !== this.from.slideId || editing !== null)) this.stop();
  };

  /** Escape lets go of the look first, wherever the focus is; the next one closes the panel, the menu or the dialog. */
  private onKey = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !this.looking) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.stop();
  };

  private onWindowBlur = (event: Event): void => {
    if (event.target === window) this.stop();
  };
}

const triers = new WeakMap<EditorSession, Trier>();

/** The one that tries looks in this editor. */
export function trierOf(session: EditorSession): Trier {
  let trier = triers.get(session);
  if (!trier) triers.set(session, (trier = new Trier(session)));
  return trier;
}
