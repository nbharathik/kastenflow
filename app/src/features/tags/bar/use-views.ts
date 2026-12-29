// The saved views of a tag as a database shows them: which one is in front,
// and the changes to them. Every change is made to the views as they are
// saved now, so that one that comes late (an Undo) takes nothing back that
// was done since.

import { useMemo, useState } from "react";

import type { TagSchema, TagView } from "../../../lib/vault/types";
import { schemaOf } from "../../panel/properties/schemas";
import { viewsOf } from "../model";
import { useTags } from "../store";
import { changeWords, saveViews, type Told } from "../view-undo";

const viewsNow = (tag: string): TagView[] => viewsOf(schemaOf(useTags.getState().schemas, tag) ?? null);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface Views {
  views: TagView[];
  index: number;
  view: TagView;
  select(name: string): void;
  /** Saves the views, then shows `selected` when given; `told` is how it can be taken back. */
  save(next: TagView[], selected: string | undefined, told: Told | null): void;
  /** Saves the view in front as changed, a step for Ctrl+Z; `notice` is said with an Undo too. */
  change(next: TagView, notice?: string): void;
}

/** `initial` is the view shown first; `onSelect` hears of the one chosen, to remember it. */
export function useViews(tag: string, schema: TagSchema | null, initial: string | null, onSelect?: (name: string) => void): Views {
  const views = useMemo(() => viewsOf(schema), [schema]);
  const [active, setActive] = useState(initial ?? "");
  const index = Math.max(
    0,
    views.findIndex((v) => same(v.name, active)),
  );
  const view = views[index]!;

  const select = (name: string) => {
    setActive(name);
    onSelect?.(name);
  };
  const save = (next: TagView[], selected: string | undefined, told: Told | null) => {
    void saveViews(tag, next, told);
    if (selected !== undefined) select(selected);
  };
  const change = (next: TagView, notice?: string) => {
    const now = viewsNow(tag);
    if (!now.some((v) => same(v.name, view.name))) return;
    const text = notice ?? changeWords(view, next);
    save(
      now.map((v) => (same(v.name, view.name) ? next : v)),
      next.name === view.name ? undefined : next.name,
      text === null ? null : { text, notice: notice !== undefined },
    );
  };
  return { views, index, view, select, save, change };
}
