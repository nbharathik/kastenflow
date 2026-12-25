// Which part of the talk is being written. An editor's caret stands somewhere from the start, at the end of the page as a rule, before
// anybody put it there: until someone did, and while the title is written, that part is the title.

import type { RefObject } from "react";

import type { TalkSpot } from "../pages/editor/talk/api";
import type { PageEditorHandle } from "../pages/editor/PageEditor";

const TITLE: TalkSpot = { section: 0, block: 0 };
/** Typing in the text means that the caret is where it should be. A press does not yet: the caret goes there after the focus does. */
const PLACING = ["keydown", "beforeinput"] as const;
/** The caret has moved by then, also when the key that brought it here was pressed in the title. */
const PLACED = ["pointerup", "keyup"] as const;

export class TalkPlace {
  /** Someone put the caret in the text. */
  private placed = false;

  constructor(
    private readonly editor: RefObject<PageEditorHandle | null>,
    private readonly text: RefObject<HTMLElement | null>,
  ) {}

  /** The page of the text, with its title. */
  private page(): HTMLElement | null {
    return this.text.current?.closest<HTMLElement>(".kasten-page") ?? null;
  }

  private inText(at: EventTarget | null): boolean {
    return at instanceof Element && at.closest(".ProseMirror") !== null && (this.text.current?.contains(at) ?? false);
  }

  private titleHasFocus(): boolean {
    const on = document.activeElement;
    return on !== null && on.classList.contains("kasten-page-title") && (this.page()?.contains(on) ?? false);
  }

  spot(): TalkSpot {
    if (!this.placed || this.titleHasFocus()) return TITLE;
    return this.editor.current?.talk().spot() ?? TITLE;
  }

  goTo(section: number, block: number): void {
    this.placed = true;
    this.editor.current?.talk().goTo(section, block);
  }

  /** Calls `tell` when it may be another part now; returns how to stop. */
  listen(tell: (spot: TalkSpot) => void): () => void {
    const page = this.page();
    const say = () => tell(this.spot());
    const placing = (event: Event) => {
      if (this.inText(event.target)) this.placed = true;
    };
    const placed = (event: Event) => {
      if (!this.inText(event.target)) return;
      this.placed = true;
      say();
    };
    const stop = this.editor.current?.talk().onSpot(() => {
      // Moved from elsewhere too: a heading picked in the outline.
      if (this.inText(document.activeElement)) this.placed = true;
      say();
    });
    for (const type of PLACING) page?.addEventListener(type, placing, true);
    for (const type of PLACED) page?.addEventListener(type, placed, true);
    page?.addEventListener("focusin", say);
    return () => {
      stop?.();
      for (const type of PLACING) page?.removeEventListener(type, placing, true);
      for (const type of PLACED) page?.removeEventListener(type, placed, true);
      page?.removeEventListener("focusin", say);
    };
  }
}
