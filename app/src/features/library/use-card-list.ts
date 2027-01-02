// The Library's cards as a list like every other (ui/useListKeys.ts): the
// arrows move, Enter opens, Space opens beside, X and Ctrl+Space pick, and the
// letters act. The Library keeps the picks itself, as they outlast a search
// that hides some of them and there can be more than are drawn.

import { useCallback, useLayoutEffect, useMemo, useState, type MouseEvent, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";
import { useListKeys, type ListKeys, type OpenEvent } from "../../ui/useListKeys";
import { usePageActions, type PageActions } from "../pick/use-page-actions";
import { openBeside, useBeside } from "../tags/views/beside";
import { captureCard } from "../workspace/capture-card";
import type { Group } from "./groups";
import type { Mode } from "./prefs";
import { afterPicking, columnsIn } from "./selection";

export interface CardListOptions {
  /** What holds the cards; as wide as they are. */
  box: RefObject<HTMLElement | null>;
  mode: Mode;
  /** The groups as drawn. */
  groups: readonly Group[];
  grouped: boolean;
  /** The picked cards that are on show, and all that are on show, drawn yet or not. */
  picked: ReadonlySet<string>;
  shown: ReadonlySet<string>;
  setSelected(next: (selected: ReadonlySet<string>) => ReadonlySet<string>): void;
  onPickAll(): void;
  onOpen(path: string, event: OpenEvent): void;
  /** A card is about to be opened beside. */
  onBeside(path: string): void;
  onFold(key: string): void;
  onFilter(): void;
  titleOf(path: string): string;
}

export interface CardList {
  keys: ListKeys;
  asked: PageActions;
  /** The right-click menu of a card, while it is open. */
  menuAt: { paths: string[]; x: number; y: number } | null;
  closeMenu(): void;
  /** Ctrl+click picks here, and with Alt it opens to the right as elsewhere; for RowList. */
  onClick(event: MouseEvent<HTMLElement>): void;
}

export function useCardList({ box, mode, groups, grouped, picked, shown, setSelected, onPickAll, onOpen, onBeside, onFold, onFilter, titleOf }: CardListOptions): CardList {
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setColumns(columnsIn(el.clientWidth));
    measure();
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);

  const rows = useMemo(() => {
    const lanes = groups.map((g) => ({ id: g.key, items: g.rows.map((r) => r.path), folded: g.folded }));
    return grouped ? lanes : (lanes[0]?.items ?? []);
  }, [groups, grouped]);
  const pickedPaths = useMemo(() => [...picked], [picked]);
  const [menuAt, setMenuAt] = useState<CardList["menuAt"]>(null);
  const asked = usePageActions();
  const keys = useListKeys({
    rows,
    layout: mode === "grid" ? "gallery" : "list",
    columns,
    main: true,
    pickable: true,
    picked: pickedPaths,
    onPicked: (ids) => setSelected((selected) => afterPicking(selected, shown, ids)),
    onPickAll,
    // On show, but behind "Show more".
    staysPicked: (path) => shown.has(path),
    onOpen,
    onPeek: (path) => {
      if (path !== null) onBeside(path);
      openBeside(path);
    },
    peek: useBeside(),
    onNew: captureCard,
    onFilter,
    onFold: grouped ? onFold : undefined,
    actions: asked.actions,
    onMenu: (path, at) => setMenuAt({ paths: picked.has(path) ? [...picked] : [path], ...at }),
    textOf: titleOf,
  });
  const onClick = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row;
      if (row === undefined || !(event.ctrlKey || event.metaKey) || event.altKey || keys.shape.heads.has(row)) return;
      event.preventDefault();
      keys.pick(row);
    },
    [keys],
  );
  return { keys, asked, menuAt, closeMenu: useCallback(() => setMenuAt(null), []), onClick };
}
