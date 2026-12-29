// What the keys S D M T Del and Ctrl+K ask for in a view of pages. They open
// the same panels as the buttons of the bar for picked pages, for the picked
// ones, or, when none is picked, for the current row: the bar then stands for
// that one row until the panel closes.
//
//   const asked = usePageActions({ properties });
//   const keys = useListKeys({ …, actions: asked.actions });
//   <PagesBar rows={picked} asked={asked} … />

import { useMemo, useState } from "react";

import type { PropDef } from "../../lib/vault/types";
import type { ListAction } from "../../ui/list-core";
import { dateDef, statusDef } from "./page-props";

/** The panels of the bar: "view" is "Put in a view", "page" is "Put inside a page", "all" is everything (Ctrl+K). */
export type PickMenu = "view" | "status" | "date" | "tag" | "untag" | "move" | "set" | "page" | "board" | "all" | "trash";

/** What is open, and the paths of the pages it was asked for. Null `paths`: the picked ones (a button of the bar). */
export interface Asking {
  menu: PickMenu;
  paths: readonly string[] | null;
}

export interface PageActions {
  /** Opens a panel (or asks for the trash); null closes what is open. */
  ask(menu: PickMenu | null, paths?: readonly string[] | null): void;
  asking: Asking | null;
  /** For `useListKeys`: S, D, M, T, Del and Ctrl+K. S and D only where the pages have a status or a date. */
  actions: Partial<Record<ListAction, (ids: string[]) => void>>;
}

export interface PageActionOptions {
  /** The properties the pages have, as given to the bar. */
  properties?: readonly PropDef[];
  /** The page of a row, where a row's id is not its path. Null for a row that is not a page. Keep the function while nothing changed. */
  pathOf?(id: string): string | null;
}

const NONE: readonly PropDef[] = [];

export function usePageActions({ properties = NONE, pathOf }: PageActionOptions = {}): PageActions {
  const [asking, setAsking] = useState<Asking | null>(null);
  const status = statusDef(properties) !== null;
  const date = dateDef(properties) !== null;
  return useMemo(() => {
    const ask = (menu: PickMenu | null, paths: readonly string[] | null = null) => setAsking(menu && { menu, paths });
    const on = (menu: PickMenu) => (ids: string[]) => {
      const paths = pathOf ? [...new Set(ids.map(pathOf))].filter((path): path is string => path !== null) : ids;
      if (paths.length > 0) ask(menu, paths);
    };
    const actions: PageActions["actions"] = { move: on("move"), tag: on("tag"), trash: on("trash"), all: on("all") };
    if (status) actions.status = on("status");
    if (date) actions.date = on("date");
    return { ask, asking, actions };
  }, [asking, status, date, pathOf]);
}
