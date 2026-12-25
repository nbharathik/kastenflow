// Design ideas: other ways to show what is on the slide. The engine finds the looks made of the slide's own content (its list as steps,
// its picture larger, its figure on its own); the layouts of the deck's theme that have a slot for everything the slide holds come after
// them, the person's own among them. No model is asked, and the same slide always gives the same ideas. An idea is a list of operations
// that one undo takes back, and the slide as it would look.

import { type Deck, DeckEngine, type Layout, type PlaceholderDef, type Slide } from "@kasten-slides/wasm";

import { hasContent, usedRoles } from "./content.ts";

type Operations = Parameters<DeckEngine["applyBatch"]>[0];
/** One operation of a batch, typed by its name: the tuple is checked against that operation's input. */
const step = (operation: Operations[number]): Operations[number] => operation;

export interface Idea {
  id: string;
  label: string;
  /** One line on what changes. */
  hint: string;
  /** The slide as it would look, for the thumbnail. */
  preview: Slide;
  /** The slots of the layout that the slide has nothing for yet, to be shown as frames, in the slide's units. */
  gaps?: readonly PlaceholderDef[];
  operations: Operations;
}

/** The most ideas offered. */
export const MOST_IDEAS = 6;
/** With this many, a layout that would leave a place for words empty is not offered as well. */
const ENOUGH_IDEAS = 4;

/** Layouts for one place in a talk. Offering them for any slide that has a title and words would be noise. */
const FOR_ONE_PLACE: ReadonlySet<string> = new Set(["title", "section", "agenda", "references", "thanks", "code"]);

/** What a layout is, in words a person would use, from where its slots are. */
export function describeLayout(layout: Layout, size: { w: number; h: number }): string {
  const slots = layout.placeholders;
  const picture = slots.find((slot) => slot.kind === "image");
  if (picture) {
    const area = (picture.w * picture.h) / (size.w * size.h);
    if (area >= 0.75) return "Full picture";
    if (picture.w >= size.w * 0.7) return "Larger picture";
    return picture.x + picture.w / 2 < size.w / 2 ? "Picture left" : "Picture right";
  }
  if (slots.some((slot) => slot.role === "label2")) return layout.label;
  const bodies = slots.filter((slot) => /^(body|text)\d*$/.test(slot.role));
  if (bodies.length >= 2) return bodies.length === 2 ? "Two columns" : `${bodies.length} columns`;
  if (slots.some((slot) => slot.role === "number")) return "Big number";
  if (slots.some((slot) => slot.role === "quote")) return "Quote";
  return layout.label;
}

/**
 * The slide as it would look on a layout. Words go with their slot by themselves. A chart, a table or a picture in a slot has a box of its
 * own, which the engine works out: it is asked, on a deck of this one slide.
 */
function onLayout(deck: Deck, slide: Slide): (layout: string) => Slide {
  const simple = (layout: string): Slide => ({ ...slide, layout });
  if (!slide.elements.some((element) => element.placeholder && element.type !== "text" && element.x != null)) return simple;
  const alone = JSON.stringify({ ...deck, slides: [slide], sections: [] });
  return (layout) => {
    try {
      const scratch = DeckEngine.open(alone);
      try {
        scratch.apply("set_layout", { slide: slide.id, layout });
        return scratch.deck.slides[0] ?? simple(layout);
      } finally {
        scratch.dispose();
      }
    } catch {
      return simple(layout);
    }
  };
}

/** The layouts the slide could move to, best first: every role that holds something must have a slot there. */
function layoutIdeas(deck: Deck, slide: Slide): Idea[] {
  const used = usedRoles(slide);
  if (used.length === 0) return [];
  const previewOn = onLayout(deck, slide);
  return deck.theme.layouts
    .filter((layout) => layout.name !== slide.layout && !FOR_ONE_PLACE.has(layout.name) && used.every((role) => layout.placeholders.some((slot) => slot.role === role)))
    .map((layout) => {
      const filled = layout.placeholders.filter((slot) => used.includes(slot.role)).length;
      const gaps = layout.placeholders.filter((slot) => !used.includes(slot.role));
      // A slot with nothing to put in it is a prompt left on the slide: fewer of those is better, and a place for a picture says more
      // than a second place for words.
      return { layout, gaps, score: filled - gaps.reduce((sum, slot) => sum + (slot.kind === "image" ? 0.75 : 1.5), 0) };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ layout, gaps }) => ({
      id: `layout:${layout.name}`,
      label: describeLayout(layout, deck.size),
      hint: `Use the "${layout.label}" layout`,
      preview: previewOn(layout.name),
      gaps,
      operations: [step(["set_layout", { slide: slide.id, layout: layout.name }])],
    }));
}

/** Four to six ideas for the slide, or fewer when it has little to arrange. The looks made of its own content come first, then layouts. */
export function designIdeas(engine: Pick<DeckEngine, "deck" | "ideas">, slide: Slide, most = MOST_IDEAS): Idea[] {
  if (!hasContent(slide)) return [];
  const looks = engine.ideas(slide.id).map(
    (idea): Idea => ({
      id: `look:${idea.look}`,
      label: idea.label,
      hint: idea.hint,
      preview: idea.slide,
      operations: [step(["rearrange_slide", { slide: slide.id, look: idea.look }])],
    }),
  );
  const seen = new Set<string>();
  // Two that look the same to a person are one idea.
  const all = [...looks, ...layoutIdeas(engine.deck, slide)].filter((idea) => !seen.has(idea.label) && seen.add(idea.label));
  return all.filter((idea, i) => i < ENOUGH_IDEAS || !idea.gaps?.some((slot) => slot.kind !== "image")).slice(0, most);
}
