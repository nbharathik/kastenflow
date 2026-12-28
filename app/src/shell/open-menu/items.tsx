// What the Open menu offers, as items for `Menu` and `MenuItems`. Every menu
// of a thing begins with `openEntries`, the same three in every view: Open,
// Open beside, and the other ways one step away. Where a thing has no menu of
// its own a right-click shows `openItems`: those, Show on Home and Copy link.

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
import type { OpenHow } from "../../features/workspace/store";
import type { MenuEntry, MenuItem } from "../menu-types";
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

interface Way {
  how: Exclude<OpenHow, "here" | "peek">;
  label: string;
  icon: IconName;
  hint?: string;
}

/** Every way to open `target`, in the order and the words of Settings. A deck, a diagram and a view have no peek, and a view is not put in the side stack, which holds pages. */
function waysOf(target: OpenTarget): Way[] {
  const path = pathOf(target);
  const peeks = Boolean(path) && !isDeckTarget(target) && !path!.startsWith("#");
  return [
    { how: "full", label: OPENS_LABEL.here, icon: "expand" },
    ...(peeks
      ? ([
          { how: "peek-side", label: OPENS_LABEL["peek-side"], icon: "peek-side" },
          { how: "peek-center", label: OPENS_LABEL["peek-center"], icon: "peek-center" },
        ] satisfies Way[])
      : []),
    { how: "right", label: OPENS_LABEL.right, icon: "split", hint: "Ctrl+Alt+click" },
    { how: "tab", label: OPENS_LABEL.tab, icon: "external", hint: "Ctrl+click" },
    ...(path ? ([{ how: "stack", label: OPENS_LABEL.stack, icon: "stack", hint: editorKeys("Shift+click") }] satisfies Way[]) : []),
  ];
}

const wayItem = ({ how, label, icon: name, hint }: Way, go: (how: Way["how"]) => void): MenuItem => ({ label, icon: icon(name), hint, onSelect: () => go(how) });

/** The ways to open `target` by themselves: full page, side peek, center peek, to the right, new tab. */
export const waysToOpen = (target: OpenTarget): MenuItem[] =>
  waysOf(target)
    .filter(({ how }) => how !== "stack")
    .map((way) => wayItem(way, (how) => openAs(target, how)));

/** For what is open already: only the other ways, one step away. */
export const openInEntry = (target: OpenTarget): MenuEntry => ({ label: "Open in", icon: icon("layout"), submenu: waysToOpen(target).slice(1) });

interface OpenOptions {
  /** How the view opens it, where it has a way of its own. */
  go?(how: Way["how"]): void;
  /** The view's keys for the first two. */
  keys?: { open?: string; beside?: string };
  /** Ctrl+click picks in this list, so it is not named as a way to open. */
  ctrlPicks?: boolean;
}

/** The first entries of a thing's own menu. "Beside" is the side peek, and for what has no peek the pane to the right. */
export function openEntries(target: OpenTarget, { go = (how) => openAs(target, how), keys = {}, ctrlPicks = false }: OpenOptions = {}): MenuEntry[] {
  const ways = waysOf(target);
  const beside = ways.some(({ how }) => how === "peek-side") ? "peek-side" : "right";
  const others = ways.filter(({ how }) => how !== "full" && how !== beside).map((way) => (ctrlPicks && way.how === "tab" ? { ...way, hint: undefined } : way));
  const [first] = others;
  return [
    { label: "Open", icon: icon("expand"), hint: keys.open, onSelect: () => go("full") },
    { label: "Open beside", icon: icon("peek-side"), hint: keys.beside, onSelect: () => go(beside) },
    others.length === 1 ? { ...wayItem(first!, go), label: "Open in new tab" } : { label: "Open in", icon: icon("layout"), submenu: others.map((way) => wayItem(way, go)) },
  ];
}

/** "Show on Home", for a file that Home can show. */
export function homeItem(target: OpenTarget): MenuItem[] {
  const path = pathOf(target);
  if (!path || !/^(?!templates\/|\.kasten\/|#).*\.(md|canvas|deck|drawio|pdf)$/i.test(path)) return [];
  const on = isOnHome(path);
  const note = noteAt(useWorkspace.getState().notes, path);
  const title = note ? titleOf(note) : path.slice(path.lastIndexOf("/") + 1).replace(/\.\w+$/, "");
  return [{ label: on ? "Take off Home" : "Show on Home", icon: icon("home"), onSelect: () => setOnHome(path, title, !on) }];
}

/** "Copy link". A place that is no page has none. */
export const linkItem = (target: OpenTarget): MenuItem[] => (linkText(target) === null ? [] : [{ label: "Copy link", icon: icon("link"), onSelect: () => copyLink(target) }]);

/** The Open menu's items for `target`: the ways to open it, Show on Home and Copy link. */
export function openItems(target: OpenTarget): MenuEntry[] {
  const rest = [...homeItem(target), ...linkItem(target)];
  return [...openEntries(target), ...(rest.length > 0 ? ["divider" as const, ...rest] : [])];
}
