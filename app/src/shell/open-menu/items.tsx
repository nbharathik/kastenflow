// What the Open menu offers, as items for `Menu` and `MenuItems`: sidebar
// rows put these ahead of their own (Rename, Move to, …), every other
// surface shows just these.

import { embedOf } from "../../features/diagrams/names";
import { useDiagrams } from "../../features/diagrams/store";
import { editorKeys } from "../../features/shortcuts/editor-keys";
import { isOnHome } from "../../features/home/home-pins";
import { setOnHome } from "../../features/home/show-on-home";
import { linkFor } from "../../features/workspace/links";
import { OPENS_LABEL } from "../../features/workspace/opens";
import { titleOf } from "../../features/workspace/names";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import { Icon, type IconName } from "../../ui/Icon";
import type { MenuItem } from "../Menu";
import type { OpenTarget } from "./store";
import { isDeckTarget, openAs, pathOf } from "./target";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** The text of a link to `target`, to paste into a page; null where there is none. */
export function linkText(target: OpenTarget): string | null {
  const path = pathOf(target);
  if (!path || path.startsWith("#")) return null;
  const { notes } = useWorkspace.getState();
  const note = noteAt(notes, path);
  if (note) return linkFor(note, notes);
  // A journal day nobody wrote in is still linked by its day.
  const day = /^journal\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path)?.[1];
  if (day) return `[[${day}]]`;
  // A diagram is shown in a page by an embed, named by its file.
  if (path.endsWith(".drawio")) return embedOf(path, useDiagrams.getState().list.map((d) => d.path));
  return /\.(canvas|deck|pdf)$/i.test(path) ? `[[${path}]]` : null;
}

/** Copies a link to `target` and says so. */
export function copyLink(target: OpenTarget): void {
  const text = linkText(target);
  if (!text) return;
  void navigator.clipboard?.writeText(text);
  useWorkspace.getState().toast("Link copied");
}

/** The ways to open `target`, in the order and the words of Settings: full
 * page, side peek, center peek, to the right, new tab. A deck has no peek. */
export function waysToOpen(target: OpenTarget): MenuItem[] {
  const path = pathOf(target);
  const peeks = Boolean(path) && !isDeckTarget(target) && !path!.startsWith("#");
  return [
    { label: OPENS_LABEL.here, icon: icon("expand"), onSelect: () => openAs(target, "full") },
    ...(peeks
      ? [
          { label: OPENS_LABEL["peek-side"], icon: icon("peek-side"), onSelect: () => openAs(target, "peek-side") },
          { label: OPENS_LABEL["peek-center"], icon: icon("peek-center"), onSelect: () => openAs(target, "peek-center") },
        ]
      : []),
    { label: OPENS_LABEL.right, icon: icon("split"), hint: "Ctrl+Alt+click", onSelect: () => openAs(target, "right") },
    { label: OPENS_LABEL.tab, icon: icon("external"), hint: "Ctrl+click", onSelect: () => openAs(target, "tab") },
  ];
}

/** "Show on Home", for a file that Home can show. */
function homeItem(target: OpenTarget): MenuItem[] {
  const path = pathOf(target);
  if (!path || !/^(?!templates\/|\.kasten\/|#).*\.(md|canvas|deck|drawio|pdf)$/i.test(path)) return [];
  const on = isOnHome(path);
  const note = noteAt(useWorkspace.getState().notes, path);
  const title = note ? titleOf(note) : path.slice(path.lastIndexOf("/") + 1).replace(/\.\w+$/, "");
  return [{ label: on ? "Take off Home" : "Show on Home", icon: icon("home"), onSelect: () => setOnHome(path, title, !on) }];
}

/** The Open menu's items for `target`: the ways to open it, the side stack,
 * and Copy link. A place that is no page has no link. */
export function openItems(target: OpenTarget): (MenuItem | "divider")[] {
  return [
    ...waysToOpen(target),
    // The stack holds pages: a view has none to put there.
    ...(pathOf(target) ? [{ label: OPENS_LABEL.stack, icon: icon("stack"), hint: editorKeys("Shift+click"), onSelect: () => openAs(target, "stack") }] : []),
    ...homeItem(target),
    ...(linkText(target) !== null ? ["divider" as const, { label: "Copy link", icon: icon("link"), onSelect: () => copyLink(target) }] : []),
  ];
}
