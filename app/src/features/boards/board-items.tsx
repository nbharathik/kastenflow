// The rows for a whole whiteboard, the same in its tile's menu, on a
// right-click of the tile, and in the menu of the open board.

import { hiddenItem } from "../hidden-from-ai/switch";
import type { NoteMeta } from "../../lib/vault/types";
import type { MenuEntry, MenuItem } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { useWorkspace } from "../workspace/store";
import { projects } from "../workspace/tree";
import { duplicateBoard, moveBoard } from "./actions";
import { askBoardTitle } from "./rename-request";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export interface BoardAt {
  path: string;
  title: string;
  /** The project's folder name, null outside projects. */
  project: string | null;
}

/** Where the board can go: every project but its own, and out of the one it is in. */
function placesFor(board: BoardAt, notes: readonly NoteMeta[]): MenuEntry[] {
  const others = projects(notes).filter((p) => p.project && p.project !== board.project);
  const to = others.map((p) => ({ id: p.project!, label: p.title, title: p.title, icon: icon("folder"), onSelect: () => void moveBoard(board.path, p.project!) }));
  if (!board.project) return to;
  const out = { id: "", label: "Not in a project", icon: icon("board"), onSelect: () => void moveBoard(board.path, null) };
  return to.length > 0 ? [...to, "divider", out] : [out];
}

/** Rename, duplicate, move to a project, hide from AI. `open`: the board is the one in view, so its copy opens too; `copies`: more ways to make one of it. */
export function boardRows(board: BoardAt, notes: readonly NoteMeta[], { open = false, copies = [] }: { open?: boolean; copies?: readonly MenuEntry[] } = {}): MenuEntry[] {
  const places = placesFor(board, notes);
  return [
    { label: "Rename…", icon: icon("edit"), onSelect: () => askBoardTitle(board.path, board.title) },
    { label: "Duplicate", icon: icon("copy"), onSelect: () => void duplicateBoard(board.path, open) },
    ...(places.length > 0 ? [{ label: "Move to project", icon: icon("move-to"), submenu: places }] : []),
    ...copies,
    hiddenItem(board.path, board.title),
  ];
}

export const trashRow = (path: string): MenuItem => ({ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => void useWorkspace.getState().trash(path) });

/** Those, and the way to the trash. */
export const boardItems = (board: BoardAt, notes: readonly NoteMeta[]): MenuEntry[] => [...boardRows(board, notes), "divider", trashRow(board.path)];
