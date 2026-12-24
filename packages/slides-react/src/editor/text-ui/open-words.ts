// The words typed in an open text box or table cell, on their way into the deck. They are written a moment after the last key, whenever the
// session asks for them (a save, an undo, the editor closing) and when the box is left, so that a crash takes a moment's typing at most and the
// filmstrip shows them. One visit to a box is one step of undo, however often its words were written.

import type { Text } from "@kasten-slides/wasm";
import { useEffect, useMemo, useRef } from "react";

import type { EditorSession } from "../session/session.ts";

/** How long after the last key the words are written, in milliseconds. */
export const WRITE_DELAY = 600;

/** The box that is open. */
export interface OpenBox {
  /** The slide it was opened on: the visit can end because the person went to another. */
  slide: string;
  /** Its words in the deck, null when it is gone. */
  held(): Text | null;
  /** Writes its words, as a step of undo or (`join`) as part of the last one. */
  put(text: Text, join: boolean): void;
  /** Whether the last step is one that its first words belong to: the box was made just now. */
  fresh?(): boolean;
  /** Whether an input method is in the middle of a word. It is left to end before the words are written. */
  composing(): boolean;
}

const same = (a: Text | null, b: Text | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

export class OpenWords {
  /** Typed and not in the deck yet. */
  private typed: Text | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What the box said when it was opened. */
  private readonly opened: Text | null;
  /** What it said before the step that this visit made; null when there is none, or when the words went into the step that made the box. */
  private before: Text | null = null;
  /** The count of changes to the deck as this visit last wrote: the same count now means that its step is still the last one. */
  private revision: number | null = null;

  constructor(
    private readonly session: EditorSession,
    private readonly box: () => OpenBox,
  ) {
    this.opened = box().held();
  }

  /** The words typed and not in the deck yet: the box goes on showing them, whatever else changes on the slide. */
  get waiting(): Text | null {
    return this.typed;
  }

  /** The words changed: they are written once the typing rests. */
  type(text: Text): void {
    this.typed = text;
    this.wait();
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => (this.box().composing() ? this.wait() : this.write()), WRITE_DELAY);
  }

  /** Writes the words typed, if there are any that the deck does not have. */
  write = (): void => {
    clearTimeout(this.timer);
    const text = this.typed;
    this.typed = null;
    const { held, put, fresh, slide } = this.box();
    const now = held();
    if (!text || !now || same(text, now)) return;
    const last = this.revision === this.session.state.revision;
    // Everything typed was taken out again, so the step goes too: undo would seem to do nothing. (On another slide it would lead back here.)
    if (last && this.before && same(text, this.before) && this.session.state.slideId === slide) {
      this.before = null;
      this.revision = null;
      return this.session.takeBack();
    }
    const join = last || fresh?.() === true;
    if (!join) this.before = now;
    else if (!last) this.before = null;
    put(text, join);
    this.revision = this.session.state.revision;
  };

  /** Puts away all that was typed in this visit, written or not: Escape in a table cell. */
  drop(): void {
    this.typed = this.revision === null ? null : this.opened;
    this.write();
  }
}

/**
 * The words of the box that is open, for as long as its layer is shown. Whatever ends the visit, by any route, writes what was typed; while it
 * goes on the session can ask for the words too, without the box being left first.
 */
export function useOpenWords(session: EditorSession, box: OpenBox): OpenWords {
  const latest = useRef(box);
  latest.current = box;
  const words = useMemo(() => new OpenWords(session, () => latest.current), [session]);
  useEffect(() => {
    const forget = session.registerOpenWriter(words.write);
    return () => {
      forget();
      words.write();
    };
  }, [session, words]);
  return words;
}
