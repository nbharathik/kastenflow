// "/smart": a menu of small live blocks. A starter makes a smart page beside
// this one and shows it here at once; a smart page there is already can be
// shown too; "See all…" opens the gallery, which stands in the same spot.
// Typing narrows the menu. While smart pages are off it holds one row, which
// turns them on and goes on to the rest.

import type { Ctx } from "@milkdown/kit/ctx";
import type { EditorView } from "@milkdown/kit/prose/view";

import { linksOf, type LinkProvider, type SmartEmbed, type SmartPageLink, type SmartStarter } from "../links";
import { closesWith } from "../ui/close-with-editor";
import type { Rect } from "../ui/dom";
import { Popover, type MenuItem, type MenuSection } from "../ui/popover";
import { markSpot, takeSpot } from "./embed-spot";
import { placeEmbed } from "./mention";

/** Rows of a kind the menu shows; "See all…" has the rest. */
const MOST = 12;
const MOST_PAGES = 12;

/** The starters the words find, those starting with them first. */
export function matchStarters(starters: readonly SmartStarter[], query: string): SmartStarter[] {
  const q = query.trim().toLowerCase();
  const starts = (s: SmartStarter) => s.name.toLowerCase().startsWith(q);
  return starters
    .filter((s) => s.name.toLowerCase().includes(q) || s.words.split(" ").some((word) => word.startsWith(q)))
    .sort((a, b) => Number(starts(b)) - Number(starts(a)))
    .slice(0, MOST);
}

const matchPages = (pages: readonly SmartPageLink[], query: string): SmartPageLink[] => {
  const q = query.trim().toLowerCase();
  return pages.filter((p) => p.title.toLowerCase().includes(q)).slice(0, MOST_PAGES);
};

interface Picks {
  starter(starter: SmartStarter): void;
  page(page: SmartPageLink): void;
  gallery(): void;
  ask(): void;
  turnOn(): void;
}

function sections(links: LinkProvider, query: string, more: () => void, picks: Picks): MenuSection[] {
  const off = links.smartOff?.();
  if (off) return [{ title: "Smart pages are off", items: [{ key: "turn-on", label: off.label, description: off.text, icon: "icon:code", onPick: picks.turnOn }] }];
  const pageItem = (p: SmartPageLink): MenuItem => ({ key: `page:${p.embed}`, label: p.title, hint: p.hint, icon: "icon:page", onPick: () => picks.page(p) });
  const starters: MenuItem[] = matchStarters(links.smartStarters?.(more) ?? [], query).map((s) => ({ key: `starter:${s.id}`, label: s.name, description: s.summary, icon: `icon:${s.icon}`, onPick: () => picks.starter(s) }));
  const pages = links.smartPages?.(more) ?? [];
  // Typed words look through the pages too; without any they stay folded, so that the menu is short.
  const found: MenuItem[] = query.trim() !== "" ? matchPages(pages, query).map(pageItem) : [];
  const show: MenuItem[] = query.trim() === "" && pages.length > 0 ? [{ key: "existing", label: "Show an existing smart page", icon: "icon:layers", submenu: () => [{ items: matchPages(pages, "").map(pageItem) }] }] : [];
  return [
    { title: query.trim() ? `New smart block: ${query.trim()}` : "New smart block", items: starters },
    { title: "Smart pages", items: found },
    {
      items: [
        ...show,
        { key: "all", label: "See all…", icon: "icon:gallery", onPick: picks.gallery },
        { key: "ask", label: "Ask AI to make one", icon: "icon:sparkle", onPick: picks.ask },
      ],
    },
  ];
}

/** Takes the first embed that says `embed` out again, with the line made for it unless it went into an empty one; what else was typed
 * stays. True when it is gone, whoever took it; false when this editor has no page any more. */
export function takeOutEmbed(view: EditorView, embed: string, line: boolean): boolean {
  if (view.isDestroyed) return false;
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "wiki_link" && node.attrs.embed === true && node.attrs.value === embed) at = pos;
    return at < 0;
  });
  if (at < 0) return true;
  const $at = view.state.doc.resolve(at);
  const alone = $at.parent.childCount === 1;
  view.dispatch(line && alone ? view.state.tr.delete($at.before(), $at.after()) : view.state.tr.delete(at, at + $at.parent.child($at.index()).nodeSize));
  return true;
}

/** Places the embed of something that is being made: a spot holds the place meanwhile, and moves with the edits made around it. */
function placeMade(view: EditorView, spot: object, made: Promise<SmartEmbed | null>): void {
  void made.then(
    (done) => {
      const at = takeSpot(view, spot);
      if (!done) return;
      if (at < 0) return done.placed(null);
      const { selection, doc } = view.state;
      const { parent } = doc.resolve(at);
      const own = !(parent.type.name === "paragraph" && parent.content.size === 0);
      // The caret follows only if it is still where the embed was asked for.
      placeEmbed(view, at, done.embed, selection.empty && selection.from === at);
      done.placed(() => takeOutEmbed(view, done.embed, own));
    },
    () => takeSpot(view, spot),
  );
}

/** Opens the gallery for the place at `pos`, which is held while it is open. */
function openGallery(view: EditorView, links: LinkProvider, pos: number): void {
  if (!links.blockGallery) return;
  const spot = markSpot(view, pos, "Choosing a block…");
  let at = -1;
  links.blockGallery(
    {
      insert: (embed) => {
        if (at >= 0 && !view.isDestroyed) placeEmbed(view, at, embed);
      },
      insertMade: (made, waiting) => {
        if (at >= 0 && !view.isDestroyed) placeMade(view, markSpot(view, at, waiting), made);
      },
    },
    () => {
      at = takeSpot(view, spot);
    },
  );
}

/** Opens the menu at `pos`, an empty place in the page. */
export function startSmartPick(view: EditorView, ctx: Ctx, pos: number): Popover {
  const links = linksOf(ctx);
  let query = "";
  const caret = (): Rect => {
    try {
      return view.coordsAtPos(pos);
    } catch {
      // No layout (tests) or a stale position.
      return view.dom.getBoundingClientRect();
    }
  };

  const picks: Picks = {
    starter: (starter) => {
      if (links.createSmart) placeMade(view, markSpot(view, pos, `Making “${starter.name}”…`), links.createSmart(starter.id));
    },
    page: (page) => placeEmbed(view, pos, page.embed),
    gallery: () => openGallery(view, links, pos),
    ask: () => links.askSmart?.(),
    turnOn: () => {
      const spot = markSpot(view, pos, "Turning on smart pages…");
      void (links.smartOff?.()?.open() ?? Promise.resolve(true)).then(
        (on) => {
          const at = takeSpot(view, spot);
          if (on && at >= 0) startSmartPick(view, ctx, at);
        },
        () => takeSpot(view, spot),
      );
    },
  };

  const build = (): MenuSection[] => sections(links, query, more, picks);
  /** A list came in while the menu is open. */
  function more(): void {
    if (menu?.isOpen) menu.setSections(build());
  }
  let menu: Popover | null = null;
  menu = new Popover(build(), { anchor: caret, ownKeys: true, label: "Smart block", emptyText: "Nothing matches", onClose: () => window.removeEventListener("keydown", typed, true) });
  // The menu keeps typing from the page; the words are for narrowing it.
  function typed(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || !menu) return;
    const next = event.key === "Backspace" ? query.slice(0, -1) : event.key.length === 1 ? query + event.key : query;
    if (next === query) return;
    query = next;
    menu.setSections(build());
  }
  window.addEventListener("keydown", typed, true);
  return closesWith(view, menu);
}
