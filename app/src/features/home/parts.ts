// Home's parts as blocks of a page: each by its name, `![[#view:Today]]` on a
// line of its own (HomePart.tsx draws it). And the text of a page that shows
// what Home shows. Pure.

import type { IconName } from "../../ui/icons";
import { HOME_SECTIONS, homeSections, homeZones, inZone, type HomeSection } from "./sections";

/** A section of Home, or the line at its top. */
export type HomePartId = HomeSection | "note";

export interface HomePartDef {
  id: HomePartId;
  label: string;
  icon: IconName;
  hint: string;
  /** What a page says in its place while there is nothing in it. */
  none?: string;
}

/** Those that can have nothing in them; the others say so themselves. */
const NONE: Partial<Record<HomeSection, string>> = {
  needs: "Nothing waits for you",
  goon: "What you work on shows here",
  projects: "Your projects show here",
  pinned: "What you pin to Home shows here",
  earlier: "Nothing from earlier today",
  favourites: "Notes you star show here",
  inbox: "The Inbox is empty",
  boards: "Your whiteboards show here",
  decks: "Your slides show here",
};

export const HOME_PARTS: readonly HomePartDef[] = [
  { id: "note", label: "Quick note", icon: "compose", hint: "One line to write something down, find a page or ask the AI" },
  ...HOME_SECTIONS.map(({ id, label, icon, hint }) => ({ id, label, icon, hint, ...(NONE[id] && { none: NONE[id] }) })),
];

const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
/** Said the other way round the world. */
const SAME: Readonly<Record<string, string>> = { favorites: "favourites" };

/** The part called `name`, by its name as Home shows it or its short one, however it is written: "To-dos", "todos" and "todo" are one. */
export function partNamed(name: string): HomePartDef | null {
  const wanted = SAME[plain(name)] ?? plain(name);
  return HOME_PARTS.find(({ id, label }) => plain(label) === wanted || id === wanted) ?? null;
}

/** The parts of Home that stand in a page's text. */
export const partsIn = (text: string): ReadonlySet<HomePartId> =>
  new Set([...text.matchAll(/!\[\[[^\]#|]*#view:([^\]|]+)/gi)].flatMap(([, name]) => partNamed(name!)?.id ?? []));

/** What a page says to show a part of Home, without the brackets. */
export const partLink = ({ label }: Pick<HomePartDef, "label">): string => `#view:${label}`;

const embed = (id: HomePartId) => `![[${partLink(HOME_PARTS.find((part) => part.id === id)!)}]]`;

/** The text of a page with what Home shows for the saved preference: the line at the top, and under it the person's parts in their order, in its two columns. */
export function homeText(saved: readonly string[] | null): string {
  const sections = homeSections(saved);
  const zones = homeZones(saved);
  const [main, side] = (["main", "side"] as const).map((zone) => inZone(sections, zone, zones, saved !== null).map(embed));
  const parts = main!.length > 0 && side!.length > 0 ? ["<!-- columns 65/35 -->", ...main!, "<!-- column -->", ...side!, "<!-- /columns -->"] : [...main!, ...side!];
  return `${[embed("note"), ...parts].join("\n\n")}\n`;
}
