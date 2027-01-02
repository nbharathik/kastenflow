// The one bar for several picked pages, in every view, the Library, a project's
// pages and a page itself: put them in a view, set their status or date, tag,
// move, and everything else under "All" (Ctrl+K). Always render it: it shows by
// itself while pages are picked, or while a key asks something of one row
// (use-page-actions.ts). What it is made of loads when it first shows.

import { useEffect, useState, type ComponentType } from "react";

import type { NoteMeta, PropDef } from "../../lib/vault/types";
import type { IconName } from "../../ui/icons";
import type { ListKeys } from "../../ui/useListKeys";
import type { PageActions } from "./use-page-actions";

export interface MoreAction {
  label: string;
  icon: IconName;
  run(rows: NoteMeta[]): void;
}

export interface PagesBarProps {
  /** The list's keys: the bar gives them the focus back, and lets go through them where `onClear` is not given. */
  keys?: ListKeys;
  /** The picked pages, in the order shown. */
  rows: readonly NoteMeta[];
  /** How many can be picked in all, for "Pick all 40". */
  total?: number;
  onPickAll?(): void;
  /** Lets go of everything picked. */
  onClear?(): void;
  /** No longer needed: more than 100 pages are changed in several commits. */
  onKeepFirst?(n: number): void;
  /** The properties the pages have: their status, their date and "Set property". */
  properties?: readonly PropDef[];
  /** What a person calls one of them. */
  noun?: "page" | "card" | "row";
  /** At the end of what scrolls, over its lower edge, or hung below a view that stands in a page. */
  place?: "foot" | "over" | "under";
  /** Opens panels from the list's keys. Without it the bar keeps its own. */
  asked?: PageActions;
  /** Takes them out of the view they are shown in, not out of the vault. */
  takeOut?(paths: string[]): void;
  /** What only this view can do with them, listed under "All". Keep the array while nothing changed. */
  more?: readonly MoreAction[];
  /** In place of the shared "Put in a view" panel. */
  putInView?(rows: NoteMeta[]): void;
  /** Colours of the tags, by lower-case tag. */
  tagColors?: Readonly<Record<string, string>>;
  /** After an action that worked, for counts that are to be read again. */
  onDone?(): void;
}

let Bar: ComponentType<PagesBarProps> | null = null;
/** Gets the bar ready, so that it stands there with the first pick. */
export const loadPagesBar = async (): Promise<void> => {
  Bar = (await import("./actions/Bar")).Bar;
};

export function PagesBar(props: PagesBarProps) {
  const [wanted, setWanted] = useState(false);
  const [, setReady] = useState(Bar !== null);
  if (!wanted && (props.rows.length > 0 || props.asked?.asking)) setWanted(true);
  useEffect(() => {
    if (!wanted || Bar) return;
    let here = true;
    const show = () => here && setReady(true);
    // Without the file there is no bar; the next pick asks for it again.
    void loadPagesBar().then(show, () => here && setWanted(false));
    return () => void (here = false);
  }, [wanted]);
  return wanted && Bar ? <Bar {...props} /> : null;
}
