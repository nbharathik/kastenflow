// The saved views of a tag as a database shows them: which one is in front,
// and the changes to them. Every change is made to the views as they are
// saved now, so that one that comes late (an Undo) takes nothing back that
// was done since.

import { useMemo, useState } from "react";

import type { TagSchema, TagView } from "../../../lib/vault/types";
import { schemaOf } from "../../panel/properties/schemas";
import { useWorkspace } from "../../workspace/store";
import { freshName, viewsOf } from "../model";
import { useTags } from "../store";
import { taken } from "./kinds";

const viewsNow = (tag: string): TagView[] => viewsOf(schemaOf(useTags.getState().schemas, tag) ?? null);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface Views {
  views: TagView[];
  index: number;
  view: TagView;
  select(name: string): void;
  /** Saves the views, then shows `selected` when given. */
  save(next: TagView[], selected?: string): void;
  /** Saves the view in front as changed. */
  change(next: TagView): void;
  /** Takes the view away, and offers it back. */
  remove(index: number): void;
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
  const save = (next: TagView[], selected?: string) => {
    void useTags.getState().saveViews(tag, next);
    if (selected !== undefined) select(selected);
  };
  const change = (next: TagView) => {
    const now = viewsNow(tag);
    if (!now.some((v) => same(v.name, view.name))) return;
    save(
      now.map((v) => (same(v.name, view.name) ? next : v)),
      next.name === view.name ? undefined : next.name,
    );
  };
  const remove = (at: number) => {
    const gone = views[at];
    if (!gone || views.length < 2) return;
    save(
      views.filter((_, i) => i !== at),
      at === index ? views[at === 0 ? 1 : at - 1]!.name : view.name,
    );
    useWorkspace.getState().toast(`Deleted the view “${gone.name}”`, {
      label: "Undo",
      fits: () => useTags.getState().schemas !== null,
      run: async () => {
        const now = viewsNow(tag);
        const back = taken(now, gone.name) ? { ...gone, name: freshName(now, gone.name) } : gone;
        await useTags.getState().saveViews(tag, [...now.slice(0, at), back, ...now.slice(at)]);
        if (!taken(viewsNow(tag), back.name)) return false;
        select(back.name);
        return true;
      },
    });
  };
  return { views, index, view, select, save, change, remove };
}
