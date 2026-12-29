// The look the decks of a project share: the theme and shape of one of them, kept in the project's brand kit (a field that an editor
// from before it was kept knows nothing of, and keeps). A deck that follows it says so in its own theme, with the mark of the look it
// took: when the project's look has another mark, the new one is offered. Nothing changes in a deck until the person says so.

import { type Deck, DeckEngine, type JsonValue, builtInThemes } from "@kasten-slides/wasm";

import { logoOf } from "../dialogs/theme-edit.ts";
import type { EditorSession } from "../session/session.ts";
import { BRAND_COLOR_KEYS, type BrandKit, brandOperations, emptyKit, followOperation, kitText, markOf, normaliseHex, parseKit } from "./brand.ts";
import { FOLLOWS, followedMark, withoutFollowing } from "./following.ts";

type Operations = Parameters<DeckEngine["applyBatch"]>[0];

/** The kit with the look of this deck in it. Its colours, typefaces and logo are said in the kit's own words too, for what reads only those. */
export function kitOfDeck(kit: BrandKit, deck: Deck): BrandKit {
  const { theme, size } = deck;
  const colors: BrandKit["colors"] = {};
  for (const key of BRAND_COLOR_KEYS) {
    const hex = normaliseHex(theme.colors[key]);
    if (hex) colors[key] = hex;
  }
  return {
    ...kit,
    colors,
    heading: theme.fonts.heading.family,
    body: theme.fonts.body.family,
    logo: logoOf(theme),
    theme: builtInThemes().includes(theme.name) ? theme.name : null,
    look: { theme: withoutFollowing(theme), size: { w: size.w, h: size.h } },
  };
}

/** The operations that put a project's look on a deck and have the deck follow it. */
export const lookOperations = (kit: BrandKit): Operations => [...brandOperations(kit), followOperation(kit)];

/** The kit of the project the deck is in, when that project has chosen a look. */
export async function projectKit(session: EditorSession): Promise<BrandKit | null> {
  const { brand } = session.host;
  if (!brand?.project) return null;
  const read = await brand.read();
  const kit = read?.scope === "project" ? parseKit(read.text) : null;
  return kit?.look ? kit : null;
}

/** Makes this deck's look the one the project's decks start with; this deck follows it. */
export async function shareLook(session: EditorSession): Promise<BrandKit> {
  const { brand } = session.host;
  if (!brand?.project) throw new Error("This deck is in no project.");
  const read = await brand.read();
  const own = read?.scope === "project" ? parseKit(read.text) : null;
  if (read?.scope === "project" && !own) throw new Error("The project's brand kit could not be read, so nothing was changed.");
  const kit = kitOfDeck(own ?? { ...emptyKit(), name: brand.project }, session.deck);
  await brand.save(kitText(kit), "project");
  follow(session, kit);
  return kit;
}

/** Notes in the deck that it has the project's look as it is now, so that the next one is offered. */
export function follow(session: EditorSession, kit: BrandKit | null): void {
  const mark = kit ? { mark: markOf(kit) } : null;
  if ((mark?.mark ?? null) === followedMark(session.deck.theme)) return;
  session.run(() => session.core.apply("edit_theme", { patch: { [FOLLOWS]: mark } as JsonValue }));
}

/** Puts the project's look on the deck, as one step of undo. Answers whether it was done. */
export const takeProjectLook = (session: EditorSession, kit: BrandKit): boolean => session.run(() => session.core.applyBatch(lookOperations(kit))) !== undefined;

/** The deck as it would be after these operations; nothing is changed. Null when they cannot be done. */
export function deckAfter(session: EditorSession, operations: Operations): Deck | null {
  let engine: DeckEngine | undefined;
  try {
    engine = DeckEngine.open(session.core.save());
    engine.applyBatch(operations);
    return engine.deck;
  } catch {
    return null;
  } finally {
    engine?.dispose();
  }
}
