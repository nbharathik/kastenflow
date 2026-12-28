// A short list of things to open, as the sections of a project's overview
// show them: rows of 28 px with the keys of every list. A row opens in the
// main page; its menu has the other ways.

import { memo, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";

import type { MenuEntry } from "../../../shell/menu-types";
import { homeItem, linkItem, openEntries } from "../../../shell/open-menu";
import { PointMenu } from "../../../shell/PointMenu";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { useListKeys } from "../../../ui/useListKeys";
import { howFrom, useWorkspace } from "../../workspace/store";

export interface Link {
  /** Unique in the list; the same thing may be in it twice, on two days. */
  id: string;
  path: string;
  title: string;
  icon: string;
  facts?: ReactNode;
}

interface Props<T extends Link> {
  label: string;
  items: readonly T[];
  /** The small buttons of a row. The same function on every draw. */
  actions?: (item: T) => ReactNode;
  /** More in a row's menu, over the ways to open it. */
  menu?: (item: T) => MenuEntry[];
  /** Alt+↑ and Alt+↓ on a row. */
  onStep?: (item: T, step: -1 | 1) => void;
}

export function LinkList<T extends Link>({ label, items, actions, menu, onStep }: Props<T>) {
  const [shown, setShown] = useState<{ id: string; x: number; y: number } | null>(null);
  const rows = useMemo(() => items.map((item) => item.id), [items]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const keys = useListKeys({
    rows,
    onOpen: (id, event) => useWorkspace.getState().openPath(byId.get(id)!.path, howFrom(event)),
    onMenu: (id, at) => setShown({ id, ...at }),
    textOf: (id) => byId.get(id)?.title ?? "",
  });
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined;
    const item = byId.get(keys.state.current ?? "");
    if (!onStep || !event.altKey || !step || !item) return;
    event.preventDefault();
    onStep(item, step);
  };
  const of = shown && byId.get(shown.id);
  return (
    <>
      <RowList label={label} keys={keys} size="nav" onKeyDown={onKeyDown}>
        {items.map((item) => (
          <LinkRow key={item.id} item={item} actions={actions as ((item: Link) => ReactNode) | undefined} />
        ))}
      </RowList>
      {shown && of && <PointMenu x={shown.x} y={shown.y} label={`More for ${of.title}`} items={[...openEntries(of.path), "divider", ...(menu?.(of) ?? []), ...linkItem(of.path), ...homeItem(of.path)]} onClose={() => setShown(null)} />}
    </>
  );
}

const LinkRow = memo(function LinkRow({ item, actions }: { item: Link; actions?: (item: Link) => ReactNode }) {
  return <Row id={item.id} title={item.title} mark={<IconOrEmoji icon={item.icon} />} facts={item.facts} actions={actions?.(item)} />;
});
