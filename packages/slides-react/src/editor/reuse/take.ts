// Putting slides of other decks into this one, in this deck's look or as they were, as one step of undo.

import type { Deck, DeckFont, Element, Layout, Slide, SlideOrigin } from "@kasten-slides/wasm";

import { boxOf, layoutOf } from "../../theme/index.ts";
import type { EditorSession } from "../session/session.ts";
import { blankLayoutOf } from "../session/slides.ts";
import { asItWas } from "./as-it-was.ts";
import type { FoundSlide } from "./find.ts";

/** How slides are taken: in this deck's look, or with the look they had. */
export type Look = "here" | "was";

type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];

/** Every element, those inside groups too. */
const flat = (elements: readonly Element[]): Element[] => elements.flatMap((element) => (element.type === "group" ? [element, ...flat(element.children)] : [element]));

const rolesOf = (layout: Layout | undefined): Set<string> => new Set(layout?.placeholders.map((slot) => slot.role));

/** Layouts that say what a slide is for: they have the slots of a plain one, and are a guess that is easily wrong. */
const FOR_ONE_THING = new Set(["title", "section", "agenda", "thanks"]);

/**
 * The layout of `into` a slide goes on: the one of the same name, else the one that has every slot the slide fills and is most like the
 * layout it had (called the same, with the same slots), else one without slots.
 */
export function layoutFor(into: Deck, from: Deck, slide: Slide): string {
  const { layouts } = into.theme;
  if (layoutOf(into.theme, slide.layout)) return slide.layout;
  const filled = new Set(flat(slide.elements).flatMap((element) => element.placeholder ?? []));
  const was = layoutOf(from.theme, slide.layout);
  const had = rolesOf(was);
  let best: { name: string; apart: number } | undefined;
  if (filled.size > 0) {
    for (const layout of layouts) {
      const has = rolesOf(layout);
      if (![...filled].every((role) => has.has(role))) continue;
      const slots = [...has].filter((role) => !had.has(role)).length + [...had].filter((role) => !has.has(role)).length;
      const apart = layout.label === was?.label ? -1 : slots + (FOR_ONE_THING.has(layout.name) ? 0.5 : 0);
      if (!best || apart < best.apart) best = { name: layout.name, apart };
    }
  }
  return best?.name ?? blankLayoutOf(into) ?? layouts[0]?.name ?? slide.layout;
}

/** The slide on a layout of `into`. What stood in a slot that layout lacks stays where it was, as a box of its own. */
export function inThisLook(into: Deck, from: Deck, slide: Slide): Slide {
  const layout = layoutFor(into, from, slide);
  const has = rolesOf(layoutOf(into.theme, layout));
  const seat = (element: Element): Element => {
    const inside = element.type === "group" ? { ...element, children: element.children.map(seat) } : element;
    if (inside.placeholder == null || has.has(inside.placeholder)) return inside;
    const { placeholder: _slot, ...free } = inside;
    return { ...free, ...boxOf(from.theme, slide.layout, element) } as Element;
  };
  return { ...slide, layout, elements: slide.elements.map(seat) };
}

/** What the layout of a slide that keeps its old look is called: nothing is drawn behind it. */
const BARE = "As it was";

/** A layout that draws nothing and asks for nothing, or the operation that adds one under a name that is free. */
function bareLayout(deck: Deck): { name: string; add?: Operations[number] } {
  const { layouts } = deck.theme;
  const there = layouts.find((layout) => layout.hideMaster && layout.placeholders.length === 0 && !layout.elements?.length);
  if (there) return { name: there.name };
  // The name the engine makes of the label.
  const base = "as-it-was";
  let name = base;
  for (let n = 2; layoutOf(deck.theme, name); n++) name = `${base}-${n}`;
  return { name, add: ["import_layouts", { layouts: [{ name, label: BARE, placeholders: [], hideMaster: true }] }] };
}

/** The font files the slides' words are set in that this deck does not carry yet. */
function fontsFor(into: Deck, taken: readonly { from: Deck; slide: Slide }[]): DeckFont[] {
  const known = new Set((into.present.fonts ?? []).map((font) => font.family.toLowerCase()));
  const found = new Map<string, DeckFont>();
  for (const { from, slide } of taken) {
    const carried = (from.present.fonts ?? []).filter((font) => !known.has(font.family.toLowerCase()));
    if (carried.length === 0) continue;
    const words = JSON.stringify(slide.elements).toLowerCase();
    for (const font of carried) if (words.includes(`"font":${JSON.stringify(font.family.toLowerCase())}`)) found.set(`${font.family}\n${font.src}`, font);
  }
  return [...found.values()];
}

function freshId(taken: ReadonlySet<string>): string {
  for (;;) {
    const id = `s-${Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join("")}`;
    if (!taken.has(id)) return id;
  }
}

/** The same slide with its links to slides that got a new id pointing at them. */
function relinked(slide: Slide, renamed: ReadonlyMap<string, string>): Slide {
  if (![...renamed].some(([was, is]) => was !== is)) return slide;
  return JSON.parse(JSON.stringify(slide), (key, value: unknown) => {
    const to = key === "link" && typeof value === "string" && value.startsWith("slide:") ? renamed.get(value.slice(6)) : undefined;
    return to ? `slide:${to}` : value;
  }) as Slide;
}

/** Where a slide was taken from, as the slide says it from now on. */
export const originOf = ({ deck, slide }: FoundSlide): SlideOrigin => ({ deck: deck.info.id, deckId: deck.deck.id, slide: slide.id, title: deck.info.title });

/**
 * Adds the slides after the ones picked in the filmstrip, in the order given, selects them and shows the first. They bring their notes,
 * steps and transitions, and say where they came from; notes other people left on them stay behind. Everything is one step of undo.
 * Answers the ids they have here: none when the engine refused.
 */
export function takeSlides(session: EditorSession, picked: readonly FoundSlide[], look: Look): string[] {
  if (picked.length === 0) return [];
  // The words of a box still open are a step of their own, so that undo takes the slides back and not them.
  session.commitOpen();
  const { deck } = session;
  const bare = look === "was" ? bareLayout(deck) : undefined;
  const taken = new Set([...deck.slides, ...(deck.archive ?? []).map((entry) => entry.slide)].map((slide) => slide.id));
  const ids = new Map<FoundSlide["deck"], Map<string, string>>();
  for (const { deck: from, slide } of picked) {
    const id = taken.has(slide.id) ? freshId(taken) : slide.id;
    taken.add(id);
    ids.set(from, (ids.get(from) ?? new Map<string, string>()).set(slide.id, id));
  }
  const made = picked.map((found, i) => {
    const from = found.deck.deck;
    const renamed = ids.get(found.deck)!;
    const dressed = bare ? { ...asItWas(from, found.slide, deck.theme), layout: bare.name } : inThisLook(deck, from, found.slide);
    const { comments: _notes, ...slide } = relinked(dressed, renamed);
    // Stacked under another slide only where that slide came along too; alone it would vanish under a slide it has nothing to do with.
    const backup = slide.backup === true && picked[i - 1]?.deck === found.deck;
    return { from, slide: { ...slide, id: renamed.get(found.slide.id)!, backup, origin: originOf(found) } as Slide };
  });

  const order = deck.slides.map((slide) => slide.id);
  const here = Math.max(order.indexOf(session.state.slideId), ...session.state.slideSelection.map((id) => order.indexOf(id)));
  const operations: Operations = bare?.add ? [bare.add] : [];
  const fonts = fontsFor(deck, made);
  if (fonts.length > 0) operations.push(["set_deck_fonts", { fonts: [...(deck.present.fonts ?? []), ...fonts] }]);
  let after = order[here];
  // Slides of one deck go together: each deck's page size is refitted to this one's.
  for (let start = 0; start < made.length; ) {
    const { from } = made[start]!;
    let end = start;
    while (made[end]?.from === from) end += 1;
    operations.push(["add_slides", { slides: made.slice(start, end).map(({ slide }) => slide), ...(after ? { after } : {}), fromSize: { w: from.size.w, h: from.size.h } }]);
    after = made[end - 1]!.slide.id;
    start = end;
  }
  operations.push(...sectionsOf(deck, here, made, picked));

  if (!session.run(() => session.core.applyBatch(operations))) return [];
  const added = made.map(({ slide }) => slide.id);
  session.selectSlides(added);
  return added;
}

/**
 * The sections that begin at a slide of several that are taken, where they do not cut a section of this deck in two: at its end, or before
 * a slide that begins one. One slide by itself brings no section.
 */
function sectionsOf(deck: Deck, here: number, made: readonly { from: Deck; slide: Slide }[], picked: readonly FoundSlide[]): Operations {
  if (made.length < 2) return [];
  let at = here + 1;
  while (deck.slides[at]?.backup) at += 1;
  const next = deck.slides[at];
  if (next && !(deck.sections ?? []).some((section) => section.startsAt === next.id)) return [];
  return made.flatMap(({ from, slide }, i): Operations => {
    const section = (from.sections ?? []).find((one) => one.startsAt === picked[i]!.slide.id);
    return section ? [["add_section", { at: slide.id, title: section.title }]] : [];
  });
}
