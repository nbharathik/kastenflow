// What the overview remembers in this window for each project: the tab it was
// on, table or gallery, the sort and the filters of the All tab. A convenience:
// the saved tables themselves live in the project page.

import { useCallback, useEffect, useState } from "react";

import { readDateFilter } from "../../library/date-filter";
import { DEFAULT_SORT, NO_FILTERS, type ItemFilters, type Sort, type SortKey } from "./items";

export type Mode = "table" | "gallery";

export interface OverviewPrefs {
  /** `all` (called Pages), `tasks`, `board`, `timeline`, `captures`, `graph`, or `table:<name>`. */
  tab: string;
  mode: Mode;
  sort: Sort;
  filters: ItemFilters;
}

export const DEFAULT_PREFS: OverviewPrefs = { tab: "all", mode: "table", sort: DEFAULT_SORT, filters: NO_FILTERS };

const KEY = (folder: string) => `kasten.overview:${folder}`;
const SORT_KEYS: readonly SortKey[] = ["updated", "created", "title", "type"];
const KINDS = ["all", "page", "card", "board", "deck", "diagram"] as const;

/** Reads saved preferences, taking only what is valid. */
export function readPrefs(raw: unknown): OverviewPrefs {
  const saved = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const sort = (typeof saved.sort === "object" && saved.sort !== null ? saved.sort : {}) as Record<string, unknown>;
  const filters = (typeof saved.filters === "object" && saved.filters !== null ? saved.filters : {}) as Record<string, unknown>;
  return {
    tab: typeof saved.tab === "string" && saved.tab ? saved.tab : "all",
    mode: saved.mode === "gallery" ? "gallery" : "table",
    sort: SORT_KEYS.includes(sort.key as SortKey) ? { key: sort.key as SortKey, dir: sort.dir === "asc" ? "asc" : "desc" } : DEFAULT_SORT,
    filters: {
      kind: (KINDS as readonly unknown[]).includes(filters.kind) ? (filters.kind as ItemFilters["kind"]) : "all",
      tag: typeof filters.tag === "string" && filters.tag ? filters.tag : null,
      updated: readDateFilter(filters.updated),
      created: readDateFilter(filters.created),
    },
  };
}

function load(folder: string): OverviewPrefs {
  try {
    return readPrefs(JSON.parse(localStorage.getItem(KEY(folder)) ?? "null"));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** What a tab is asked to be shown on, from outside the overview: `showOverviewTab`. */
const ASKED = "kasten-overview-tab";

/** Makes the overview of the project in `folder` show `tab`, whether it is open already or opens next. */
export function showOverviewTab(folder: string, tab: string): void {
  try {
    localStorage.setItem(KEY(folder), JSON.stringify({ ...load(folder), tab }));
  } catch {
    // An overview that is open hears it below.
  }
  window.dispatchEvent(new CustomEvent(ASKED, { detail: { folder, tab } }));
}

/** The project's overview preferences and a way to change some of them. */
export function useOverviewPrefs(folder: string): [OverviewPrefs, (patch: Partial<OverviewPrefs>) => void] {
  const [prefs, setPrefs] = useState<OverviewPrefs>(() => load(folder));
  useEffect(() => {
    const hear = (event: Event) => {
      const asked = (event as CustomEvent<{ folder: string; tab: string }>).detail;
      if (asked.folder === folder) setPrefs((current) => ({ ...current, tab: asked.tab }));
    };
    window.addEventListener(ASKED, hear);
    // Asked for while this one was hidden behind another tab: it hears of it as it is shown again.
    const kept = load(folder);
    setPrefs((current) => (current.tab === kept.tab ? current : { ...current, tab: kept.tab }));
    return () => window.removeEventListener(ASKED, hear);
  }, [folder]);
  const patch = useCallback(
    (change: Partial<OverviewPrefs>) => {
      setPrefs((current) => {
        const next = { ...current, ...change };
        try {
          localStorage.setItem(KEY(folder), JSON.stringify(next));
        } catch {
          // The choices last until the window closes.
        }
        return next;
      });
    },
    [folder],
  );
  return [prefs, patch];
}
