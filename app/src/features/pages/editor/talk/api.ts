// What the slides beside a page ask of its editor: where the caret is, when
// words change, to go to a section, and to keep a choice. It imports nothing
// of the editor, so whoever draws the slides can load it alone.

/** Where the caret is. */
export interface TalkSpot {
  /** 0 before the first heading; n in the n-th heading of level 1 or 2 at the top level of the page, or under it. */
  section: number;
  /** Which block of the section, from 0: its heading, comments and empty lines are not counted, a whole list is one. */
  block: number;
}

export interface TalkEditor {
  spot(): TalkSpot;
  /** Called when the caret comes to another block; returns how to stop. */
  onSpot(cb: (spot: TalkSpot) => void): () => void;
  /** Called in the same task as every edit; returns how to stop. */
  onEdit(cb: () => void): () => void;
  /** Puts the caret after the heading of a section, or at the start of one of its blocks, and scrolls there. */
  goTo(section: number, block?: number): void;
  /** Keeps a look for the slide of a section (for the `part`-th of its slides, from 0), or with null the usual one. One undo step. */
  setLook(section: number, look: string | null, part?: number): void;
  /** Says what was shown, or shows what was said: the block at the caret, or the blocks selected. False when there is none. */
  toggle(): boolean;
}

/** The rule for a paragraph's words; null until it is loaded. */
export type SpokenRule = ((text: string) => boolean) | null;

interface Known {
  editor: TalkEditor;
  set(on: boolean, isSpoken: SpokenRule): void;
}

/** The editors there are, by the element their text is in. */
const editors = new Map<HTMLElement, Known>();

/** An editor makes itself known; returns how to be forgotten. */
export function registerTalkEditor(dom: HTMLElement, known: Known): () => void {
  editors.set(dom, known);
  return () => void editors.delete(dom);
}

function knownIn(dom: HTMLElement | null): Known | null {
  if (!dom) return null;
  const own = editors.get(dom);
  if (own) return own;
  for (const text of dom.querySelectorAll<HTMLElement>(".ProseMirror")) {
    const known = editors.get(text);
    if (known) return known;
  }
  return null;
}

/** The editor inside this element, if there is one. */
export const talkEditorOf = (dom: HTMLElement | null): TalkEditor | null => knownIn(dom)?.editor ?? null;

/** Turns the marks of a talk on or off in an editor. */
export function setTalk(at: HTMLElement | { dom: HTMLElement }, on: boolean, isSpoken: SpokenRule): void {
  knownIn("dom" in at ? at.dom : at)?.set(on, isSpoken);
}
