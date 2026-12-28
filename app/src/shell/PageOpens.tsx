// "Always open in": where a page opens when it is clicked, and for a project the
// pages inside it (`opens` in its frontmatter). One list of choices, for the
// page's menu, its row in the sidebar and the palette. A page that makes no
// choice does as the page or project above it says.

import { useEffect, type RefObject } from "react";

import { pageFor } from "../features/workspace/page/open-page";
import { usePageLayouts } from "../features/workspace/page/page-layout";
import { OPENS_LABEL, OPENS_OFFERED, type Opens } from "../features/workspace/opens";
import { opensChoice, ownChoicesInside, ownOpens } from "../features/workspace/opens-in";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import { noteAt } from "../features/workspace/tree";
import { said } from "../lib/said";
import type { NoteMeta } from "../lib/vault/types";
import { Icon } from "../ui/Icon";
import type { MenuEntry, MenuSubmenu } from "./menu-types";
import { PointMenu } from "./PointMenu";
import { isShown } from "./visible-dom";

const ASK = "kasten:page-opens";

/** Asks the menu of the page at `path` (the one shown) to open: the palette's way to it. */
export function askPageOpens(path: string): void {
  window.dispatchEvent(new CustomEvent(ASK, { detail: path }));
}

/** Opens the menu (`open`) when the palette asks for this page's, if its buttons (`anchor`) are shown. */
export function useAskedPageOpens(path: string, anchor: RefObject<HTMLElement | null>, open: () => void): void {
  useEffect(() => {
    const on = (event: Event) => {
      const el = anchor.current;
      const pane = el?.closest(".kasten-pane");
      // With the page in two panes, the focused one answers.
      if ((event as CustomEvent<string>).detail === path && el && isShown(el) && (!pane || pane.classList.contains("is-focused"))) open();
    };
    window.addEventListener(ASK, on);
    return () => window.removeEventListener(ASK, on);
  }, [path, anchor, open]);
}

/** What sets the choice, loaded when one is picked. */
const setting = () => import("../features/workspace/set-opens");
const failed = said("Could not change where it opens");

/** A project's own page always opens in full: its choice is for the pages in it. */
const opensLabel = (note: NoteMeta) => (note.kind === "project" ? "Pages inside open in" : "Always open in");

/** The page's own choice. One just picked in an open page counts before it is in the file. */
function ownNow(note: NoteMeta): Opens | null {
  const session = pageFor(note.path);
  return session?.holds("opens") ? (usePageLayouts.getState().of.get(session)?.opens ?? null) : ownOpens(note);
}

/** The choices for the page at `path`, ticking the one in force. */
function opensRows(path: string): MenuEntry[] {
  const { notes, openPath } = useWorkspace.getState();
  const note = noteAt(notes, path);
  if (!note) return [];
  const own = ownNow(note);
  const above = opensChoice(notes, path, true);
  const { pageLinksOpen } = usePrefs.getState();
  const from = above ? `, from ${above.from.title}` : pageLinksOpen === "here" ? "" : ", from Settings";
  const same = `Same as above: ${OPENS_LABEL[above?.opens ?? pageLinksOpen]}${from}`;
  // Picking what is ticked already changes nothing, and leaves a word in the file that is not known here.
  const pick = (value: Opens | null) => () => {
    if (value !== own) void setting().then((m) => m.setOpens(note, value)).catch(failed);
  };
  const ways: readonly Opens[] = own === "stack" ? [...OPENS_OFFERED, "stack"] : OPENS_OFFERED;
  const { length } = ownChoicesInside(notes, note);
  return [
    { id: "same", label: same, title: same, checked: own === null, onSelect: pick(null) },
    ...(own === null && above ? [{ id: "go", label: `Go to ${above.from.title}`, title: `Go to ${above.from.title}`, icon: <Icon name="expand" className="size-4" />, onSelect: () => openPath(above.from.path, "full") }] : []),
    "divider",
    ...ways.map((value) => ({ label: OPENS_LABEL[value], checked: own === value, onSelect: pick(value) })),
    ...(length > 0
      ? ["divider" as const, { id: "inside", label: `Use it for ${length} ${length === 1 ? "page" : "pages"} inside too`, onSelect: () => void setting().then((m) => m.clearInside(note)).catch(failed) }]
      : []),
  ];
}

/** The submenu of a page's or project's menu. Its rows are worked out when it opens, so they are never older than the page. */
export function opensEntry(note: NoteMeta): MenuSubmenu {
  return {
    label: opensLabel(note),
    icon: <Icon name="sliders" className="size-4" />,
    get submenu() {
      return opensRows(note.path);
    },
  };
}

/** The same choices as a menu of its own, under the button it belongs to (`anchor`). */
export function PageOpensMenu({ path, anchor, onClose }: { path: string; anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const note = useWorkspace((s) => noteAt(s.notes, path));
  if (!note) return null;
  const box = anchor.current?.getBoundingClientRect();
  return <PointMenu x={(box?.right ?? 0) - 224} y={(box?.bottom ?? 0) + 4} label={opensLabel(note)} onClose={onClose} items={opensRows(path)} />;
}
