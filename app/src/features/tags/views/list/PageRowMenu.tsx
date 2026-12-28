// A page's own menu in a list or a gallery (right-click, "more", the menu
// key): the ways to open it, what the bar for picked pages can do, each with
// its key, and taking it out of a view that keeps its pages itself.

import { useMemo } from "react";

import { openItems } from "../../../../shell/open-menu";
import type { MenuEntry } from "../../../../shell/menu-types";
import { PointMenu } from "../../../../shell/PointMenu";
import { selectEntry } from "../../../../shell/select-entry";
import { Icon, type IconName } from "../../../../ui/Icon";
import type { ListKeys } from "../../../../ui/useListKeys";
import type { PageActions, PickMenu } from "../../../pick/use-page-actions";

export interface RowMenuAt {
  paths: string[];
  x: number;
  y: number;
}

interface Props {
  at: RowMenuAt;
  /** The list it is in: "Select" begins picking there. A table picks its rows itself. */
  keys?: ListKeys;
  asked: PageActions;
  /** Ctrl+click picks in this list, so the menu does not name it as a way to open. */
  ctrlPicks?: boolean;
  takeOut?(paths: readonly string[]): void;
  onClose(): void;
}

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export function PageRowMenu({ at: { paths, x, y }, keys, asked, ctrlPicks = false, takeOut, onClose }: Props) {
  const items = useMemo(() => {
    const act = (label: string, name: IconName, menu: PickMenu, hint: string): MenuEntry => ({ label, icon: icon(name), hint, onSelect: () => asked.ask(menu, paths) });
    const opens = (): MenuEntry[] => openItems(paths[0]!).map((item) => (ctrlPicks && item !== "divider" && item.hint === "Ctrl+click" ? { ...item, hint: undefined } : item));
    const out: MenuEntry[] = paths.length === 1 ? [...opens(), "divider", ...(keys ? [selectEntry(keys, paths[0]!)] : [])] : [{ heading: `${paths.length} picked pages` }];
    if (asked.actions.status) out.push(act("Set the status", "circle-dot", "status", "S"));
    if (asked.actions.date) out.push(act("Set the date", "calendar", "date", "D"));
    out.push(act("Add a tag", "hash", "tag", "T"), act("Move to…", "move-to", "move", "M"), act("Everything else…", "more", "all", "Ctrl+K"), "divider");
    if (takeOut) out.push({ label: "Take out of this view", icon: icon("remove"), onSelect: () => takeOut(paths) });
    out.push({ label: "Move to trash", icon: icon("trash"), hint: "Del", danger: true, onSelect: () => asked.ask("trash", paths) });
    return out;
  }, [paths, keys, asked, ctrlPicks, takeOut]);
  return <PointMenu x={x} y={y} label={paths.length === 1 ? "Page" : "Picked pages"} items={items} onClose={onClose} />;
}
