// A row's own menu, on right-click, the menu key and a click on its grip: open
// the page in all the ways there are, rename and copy it, its sub-items, take
// it out of the view, or move it to the trash.

import { useCallback, useState, type ReactNode } from "react";

import type { NoteMeta } from "../../../../lib/vault/types";
import type { MenuEntry } from "../../../../shell/menu-types";
import { copyLink } from "../../../../shell/open-menu/items";
import { PointMenu } from "../../../../shell/PointMenu";
import { selectItem } from "../../../../shell/select-entry";
import { Icon, type IconName } from "../../../../ui/Icon";
import type { PageActions } from "../../../pick/use-page-actions";
import { titleOf } from "../../../workspace/names";
import { useWorkspace } from "../../../workspace/store";
import { movable } from "../../../workspace/tree";
import { openBeside } from "../beside";
import { PageRowMenu } from "../list/PageRowMenu";
import { useLatest } from "./context";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

interface Options {
  /** Opens the title for renaming. */
  rename(note: NoteMeta): void;
  /** What sub-items add: make one, indent, outdent, open and shut. */
  subItems(note: NoteMeta): MenuEntry[];
  takeOut?(paths: readonly string[]): void;
  /** What the keys S D M T Del and Ctrl+K do. */
  asked: PageActions;
  /** Picks the row, or lets go of it. */
  pick(path: string): void;
  /** The picked rows: the menu of one of several is for all of them. */
  picked: readonly NoteMeta[];
}

function entriesFor(note: NoteMeta, { rename, subItems, takeOut, asked, picked, pick }: Options): MenuEntry[] {
  const { openPath, duplicate } = useWorkspace.getState();
  const own = movable(note);
  const sub = subItems(note);
  return [
    { label: "Open", icon: icon("open"), hint: "Shift+↵", onSelect: () => openPath(note.path, "here") },
    { label: "Open beside", icon: icon("peek-side"), hint: "Space", onSelect: () => openBeside(note.path) },
    { label: "Open in new tab", icon: icon("external"), hint: "Ctrl+click", onSelect: () => openPath(note.path, "tab") },
    { label: "Open to the right", icon: icon("split"), hint: "Ctrl+Alt+click", onSelect: () => openPath(note.path, "right") },
    "divider",
    selectItem(
      picked.some((one) => one.path === note.path),
      () => pick(note.path),
    ),
    { label: "Rename", icon: icon("edit"), hint: "F2", onSelect: () => rename(note) },
    ...(own
      ? [
          { label: "Duplicate", icon: icon("copy"), onSelect: () => void duplicate(note.path) },
          { label: "Move to…", icon: icon("move-to"), hint: "M", onSelect: () => asked.ask("move", [note.path]) },
        ]
      : []),
    { label: "Copy link", icon: icon("link"), onSelect: () => copyLink(note.path) },
    { label: "Everything else…", icon: icon("more"), hint: "Ctrl+K", onSelect: () => asked.ask("all", [note.path]) },
    ...(sub.length > 0 ? ["divider" as const, ...sub] : []),
    "divider",
    ...(takeOut ? [{ label: "Take out of this view", icon: icon("remove"), onSelect: () => takeOut([note.path]) }] : []),
    { label: "Move to trash", icon: icon("trash"), danger: true, hint: "Del", onSelect: () => asked.ask("trash", [note.path]) },
  ];
}

export function useRowMenu(options: Options): { menu: ReactNode; open(note: NoteMeta, x: number, y: number): void } {
  const [at, setAt] = useState<{ note: NoteMeta; many: string[] | null; x: number; y: number } | null>(null);
  const latest = useLatest(options);
  const open = useCallback(
    (note: NoteMeta, x: number, y: number) => {
      const { picked } = latest.current;
      setAt({ note, x, y, many: picked.length > 1 && picked.some((n) => n.path === note.path) ? picked.map((n) => n.path) : null });
    },
    [latest],
  );
  const close = () => setAt(null);
  const menu =
    at &&
    (at.many ? (
      <PageRowMenu at={{ paths: at.many, x: at.x, y: at.y }} asked={options.asked} takeOut={options.takeOut} onClose={close} />
    ) : (
      <PointMenu x={at.x} y={at.y} label={`Options for ${titleOf(at.note)}`} items={entriesFor(at.note, options)} onClose={close} />
    ));
  return { menu, open };
}
