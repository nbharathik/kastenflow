// What `go` does for a way to open a place, once everything that has a say in
// it is known. In order: a key held or a way picked from a menu; the peek that
// is open; the page's own "Always open in", else that of the page or project it is
// in; the view's or the link's own way; Settings.

import type { PeekSide } from "../peek/store";
import type { PeekMode } from "./prefs";
import { isStandaloneView } from "./open-kind";
import type { Opens } from "./opens";
import type { OpenHow } from "./store-layout";
import { focusedPane, HOME, opensOwnTab, samePlace, type Layout, type Place } from "./tabs";

/** The way a place opens in the end: one of the ways the layout has, or a
 * peek, in the side or center (null: the mode the open peek has). */
export type Way = { how: "here" | "tab" | "split" | "right" | "stack" } | { peek: PeekSide | null };

export interface Situation {
  /** The focused tab's place. */
  current: Place;
  layout: Layout;
  /** Settings: a click on a page opens it in a tab of its own. */
  newTabs: boolean;
  /** Settings: how a page picked in a view opens. */
  peekMode: PeekMode;
  /** The mode of the peek open now, if one is. */
  peekOpen: PeekSide | null;
  /** The place is one of the rows of the list the open peek stands beside. */
  beside?: boolean;
  /** "Always open in", of the place or the nearest it is in (opens-in.ts). */
  chosen?: Opens | null;
  /** It is a project's own page, which opens in full. */
  project?: boolean;
  /** Where Home is, when it is a page of the person's own: it opens, and is left again, as a view is. */
  home?: Place | undefined;
}

/** A deck, a diagram and a plugin's view have no peek: they open as a full tab. */
const fullTabOnly = (place: Place): boolean => Boolean(place.path) && isStandaloneView(place.view);

/** A peek shows a page, a whiteboard or a PDF: not a deck, a diagram, a view or a tag database. */
const peekable = (place: Place): boolean => Boolean(place.path) && !fullTabOnly(place) && !place.path!.startsWith("#");

/** A plain click on a page, or one in a view of many (`peek`), by what the place itself says. */
function plainWay(asked: "here" | "peek", place: Place, now: Situation): OpenHow {
  if (!peekable(place)) return asked;
  // What was opened beside a list goes on there, and a link in a peek stays in it.
  if (now.peekOpen && (asked === "peek" || now.beside)) return "peek";
  if (now.chosen) return now.chosen;
  return now.project ? "here" : asked;
}

export function wayToOpen(asked: OpenHow, place: Place, now: Situation): Way {
  let how: OpenHow = asked === "here" || asked === "peek" ? plainWay(asked, place, now) : asked;
  if (how === "full") how = "here";
  if (how === "peek-side" || how === "peek-center") {
    if (peekable(place)) return { peek: how === "peek-side" ? "side" : "center" };
    // A deck opens as a full tab, the way it would if peeking were refused.
    how = fullTabOnly(place) ? "tab" : "here";
  } else if (how === "peek") {
    if (peekable(place)) {
      // A link followed in a peek keeps that peek's mode.
      if (now.peekOpen) return { peek: null };
      if (now.peekMode !== "full") return { peek: now.peekMode };
    } else if (fullTabOnly(place) && now.peekMode !== "full") {
      how = "tab";
    }
    if (how === "peek") how = "here";
  }
  // The peek is settled before pages open in new tabs, so a view's click with
  // "Full page" chosen gets its own tab as a plain click does. A place
  // already open in a tab is gone back to there.
  if (how === "here" && now.newTabs) {
    const at = place.view === "home" ? (now.home ?? place) : place;
    const open = focusedPane(now.layout).tabs.some((t) => samePlace(t.place, at));
    if (open || opensOwnTab(now.home && samePlace(now.current, now.home) ? HOME : now.current, place)) how = "tab";
  }
  return { how: how as Exclude<OpenHow, "full" | "peek" | "peek-side" | "peek-center"> };
}
