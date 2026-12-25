// A deck nobody has named takes its name from the title of its first slide, and goes on following it until it is named by hand. The words
// and the name are one step of undo. The title keeps the name it gave (`x-names-deck`, a field every build keeps, as it keeps any it does
// not know), so the name still follows after the deck was closed. A deck that is called anything else was named by somebody, in the editor
// or in a list of decks, and is left alone, also when its title says the same as its name for a while.

import { type Element, type Slide, UNTITLED } from "@kasten-slides/wasm";

import type { EditorSession } from "../session/session.ts";

const MARK = "x-names-deck";
/** As long as the box for the name lets it be. */
const LONGEST = 200;

type TextElement = Extract<Element, { type: "text" }>;

const titleOf = (slide: Slide | undefined): TextElement | undefined => slide?.elements.find((element): element is TextElement => element.type === "text" && element.placeholder === "title");

const wordsOf = (title: TextElement | undefined): string =>
  (title?.text.paragraphs ?? [])
    .map((paragraph) => paragraph.runs.map((run) => run.t).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LONGEST);

/** The name a title gave the deck, when it gave one. */
const nameFrom = (title: TextElement | undefined): unknown => (title as unknown as Record<string, unknown> | undefined)?.[MARK];

/** Keeps the name of the session's deck in step with its first title, while nobody has given it one. Answers a function that stops it. */
export function followTitle(session: EditorSession): () => void {
  const { core } = session;
  let words = wordsOf(titleOf(session.state.deck.slides[0]));
  let revision = session.state.revision;

  /** Whether the name is not a person's: there is none, or it is the title as it was. */
  const follows = (was: string): boolean => {
    const { title, slides } = session.state.deck;
    return title.trim() === "" || title === UNTITLED || (title === was && nameFrom(titleOf(slides[0])) === title);
  };
  /** What is done to the first slide while the name follows it makes steps the name can join. */
  const open = (): void => {
    core.openSlide = follows(words) ? (session.state.deck.slides[0]?.id ?? null) : null;
  };
  open();

  const stop = session.subscribe(() => {
    if (session.ended || session.state.revision === revision) return;
    revision = session.state.revision;
    const slide = session.state.deck.slides[0];
    const title = titleOf(slide);
    const was = words;
    words = wordsOf(title);
    // An undo brings the name back with the words, and a deck read from its file again is as somebody else left it.
    const mine = session.state.settle !== "undo" && session.state.settle !== "redo" && session.state.undoLabel !== undefined;
    if (mine && slide && title && words !== was && words !== "" && words !== session.state.deck.title && follows(was)) {
      const named = words;
      session.run(() => {
        core.applyIntoLast("patch_elements", { slide: slide.id, patches: [{ id: title.id, patch: { [MARK]: named } }] });
        try {
          core.applyIntoLast("set_title", { title: named });
        } catch {
          // Words that came some other way than by writing (a slide put in place, say) made a step the name cannot join: it is one of its own.
          core.apply("set_title", { title: named });
        }
      });
    }
    open();
  });
  return () => {
    stop();
    core.openSlide = null;
  };
}
