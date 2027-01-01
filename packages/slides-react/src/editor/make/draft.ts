// Something new, made before it is on the slide: one element on an empty slide of a small deck in memory, which has the real deck's theme and
// background. The editor's own settings and its sheet of numbers work on it as on any element, and nothing of it reaches the deck until
// "Insert" takes the element out of it.

import { type Deck, DeckEngine, type Element } from "@kasten-slides/wasm";

import { designHost } from "../layouts/design-session.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { useKept } from "../../use-kept.ts";

export interface Draft {
  session: EditorSession;
  ui: EditorUi;
  /** The element that is being made. */
  id: string;
}

/** The deck with the shown slide alone in it, and nothing on that. */
export function emptyDeck({ deck, slide }: EditorSession): Deck {
  const { archive: _, sections: __, ...rest } = deck;
  const { id, layout, background } = slide;
  return { ...rest, slides: [{ id, layout, ...(background ? { background } : {}), elements: [] }] };
}

/** Opens a draft of `element`, which stands at the slide's corner: where it will be is worked out when it is shown and when it is put in. */
export function openDraft(session: EditorSession, element: Element, size: { w: number; h: number }): Draft {
  const slide = session.slide.id;
  // One engine puts the element on and the next starts with it, so that undo in the window ends at what the window opened with.
  const first = DeckEngine.open(JSON.stringify(emptyDeck(session)));
  let text: string;
  try {
    first.apply("add_elements", { slide, elements: [{ ...element, x: 0, y: 0, ...size } as Element] });
    text = first.save();
  } finally {
    first.dispose();
  }
  const inner = new EditorSession(DeckEngine.open(text), designHost(session.host), {
    // It is never saved.
    saveDelay: 24 * 3_600_000,
    onError: (message) => session.host.notify?.(message, "failed"),
  });
  const id = inner.slide.elements[0]?.id ?? "";
  inner.select([id]);
  return { session: inner, ui: new EditorUi(), id };
}

/** The element as it is in the draft now. */
export const madeIn = (draft: Draft): Element | undefined => draft.session.slide.elements.find((element) => element.id === draft.id);

/** The element to put on the slide: without the id and the place it had in the draft. */
export function takenFrom(draft: Draft): Element | undefined {
  const element = madeIn(draft);
  return element && ({ ...structuredClone(element), id: "" } as Element);
}

/** A draft that lasts as long as its window. */
export const useDraft = (session: EditorSession, make: () => Draft): Draft | null => useKept(make, (draft) => void draft.session.dispose(), [session]);
