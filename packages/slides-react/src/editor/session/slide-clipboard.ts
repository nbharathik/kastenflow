// Copy, cut and paste of slides, the filmstrip's and the grid's clipboard. A copy is the slides themselves (their notes, flags, transition,
// background, elements and steps), the sections that began at them, and where the slots of each were, so that they can go into another deck
// whose theme has no such layout. A paste is one batch of operations: one step of undo.

import type { SlidesClip } from "../clipboard/format.ts";
import { remember } from "../clipboard/store.ts";
import { wordsOf } from "../clipboard/words.ts";
import type { EditorSession } from "./session.ts";
import { type SlideOperations, addingOf, clipOf } from "./slides-clip.ts";

export class SlideClipboard {
  constructor(private readonly s: EditorSession) {}

  /**
   * Copies slides, the ones picked in the filmstrip unless some are named. Answers the clip, or null when there are none to copy. A copy
   * that is not for the clipboard (slides dragged with Alt) is not remembered as what was last copied.
   */
  copy(ids: readonly string[] = this.s.state.slideSelection, options: { cut?: boolean; remember?: boolean } = {}): SlidesClip | null {
    const clip = clipOf(this.s.deck, ids, options.cut === true);
    if (!clip) return null;
    if (options.remember !== false) remember(clip, wordsOf(clip));
    return clip;
  }

  /** Copies and then deletes. A deck keeps one slide, so cutting all of them is refused, and said. */
  cut(ids: readonly string[] = this.s.state.slideSelection): SlidesClip | null {
    const clip = this.copy(ids, { cut: true });
    if (clip) this.s.slides.remove([...ids]);
    return clip;
  }

  /**
   * Puts the slides of a copy after the last slide picked (and the backup slides stacked under it), or, with `gap`, before the slide at
   * that place in the deck (0 is the start, the number of slides the end); selects them and shows the first.
   * Each takes a new id when its own is the id of a slide the deck has, and a section that began at one of them begins at its copy
   * only where that does not cut another section in two: at the end of the deck, or before a slide that begins one. They take this deck's
   * look; with `ownLook` they keep that of the deck they come from. Resolves to the new ids.
   */
  paste(clip: SlidesClip, options: { gap?: number; ownLook?: boolean } = {}): string[] {
    const { deck } = this.s;
    const order = deck.slides.map((slide) => slide.id);
    const picked = this.s.state.slideSelection.map((id) => order.indexOf(id)).filter((at) => at >= 0);
    const gap = options.gap === undefined ? undefined : Math.min(Math.max(Math.round(options.gap), 0), order.length);
    // The start has no slide to go after: the copies go after the first, and are moved above it in the same step.
    const toStart = gap === 0;
    const here = gap !== undefined ? Math.max(gap - 1, 0) : picked.length > 0 ? Math.max(...picked) : order.indexOf(this.s.state.slideId);
    const after = order[here];
    const { operation, renamed } = addingOf(deck, clip, { after, ownLook: options.ownLook });
    // Where the block goes in the deck, to see what follows it: past the backup slides stacked under `after`.
    let at = toStart ? 0 : here + 1;
    while (!toStart && deck.slides[at]?.backup) at += 1;
    const next = deck.slides[at];
    const starting = new Set((deck.sections ?? []).map((section) => section.startsAt));
    const mayStart = here < 0 || next === undefined || starting.has(next.id);
    const ids = [...renamed.values()];
    const operations: SlideOperations = [operation];
    if (toStart) operations.push(["move_slides", { ids, to: 0 }]);
    if (mayStart) {
      for (const section of clip.sections) {
        const slide = renamed.get(section.startsAt);
        if (slide) operations.push(["add_section", { at: slide, title: section.title }]);
      }
    }
    const done = this.s.run(() => this.s.core.applyBatch(operations));
    if (!done) return [];
    this.s.selectSlides(ids);
    return ids;
  }
}
