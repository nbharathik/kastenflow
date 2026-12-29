// The state of the Settings window: which group is open, what is searched
// for, and the row marked after a jump. The group and where each group was
// scrolled to are remembered in this browser, as conveniences.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { inTauri } from "../../../../lib/api";
import { scrollBack, scrollToTop } from "../../../../lib/scroll-column";
import { commandOfRow, withCommands } from "./command-search";
import { focusRow } from "./focus";
import { entryById, groupOf, PARTS, rowDomId, searchSettings, sectionId, settingsTarget, type Found, type GroupId, type PartId, type SettingsTarget } from "./index";
import { useSettingsJump, type JumpTarget } from "./jump";
import { leave, useDrafts } from "./leaving";
import { wordsOf } from "./search";

const KEY = "kasten.settings";
const FIRST: GroupId = "appearance";
/** How long a row stays marked after a jump. */
const FLASH_MS = 1600;
/** How long after the last scroll the position is written down. */
const SCROLL_MS = 120;

type Scrolls = Partial<Record<GroupId, number>>;

interface Kept {
  group: GroupId;
  /** Pixels scrolled in each group, as it was left. */
  scroll: Scrolls;
}

function scrollsOf(saved: unknown): Scrolls {
  const out: Scrolls = {};
  if (typeof saved !== "object" || saved === null) return out;
  for (const [id, top] of Object.entries(saved)) if (groupOf(id) === id && typeof top === "number" && Number.isFinite(top) && top >= 0) out[id as GroupId] = top;
  return out;
}

function kept(): Kept {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { group?: unknown; scroll?: unknown };
    return { group: groupOf(saved.group) ?? FIRST, scroll: scrollsOf(saved.scroll) };
  } catch {
    return { group: FIRST, scroll: {} };
  }
}

function keep(patch: Partial<Kept>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...patch }));
  } catch {
    // The window opens at Appearance next time.
  }
}

export interface SettingsState {
  group: GroupId;
  query: string;
  words: string[];
  /** What the search found; null when nothing is searched for. */
  found: Found | null;
  flash: string | null;
  /** In a narrow window: the list of groups is on show, not a group. */
  listed: boolean;
  search: RefObject<HTMLDivElement | null>;
  main: RefObject<HTMLDivElement | null>;
  /** Searches for something else, or for nothing. A form of the group on show waits as it is; one in the results is asked about. */
  setQuery(query: string): void;
  /** Opens a group's page (ending any search). This, `open` and a link ask first when a half-filled form would go. */
  pick(group: GroupId): void;
  /** Opens the group of a setting, scrolled to its row. */
  open(id: string): void;
  /** In a narrow window: back to the list. */
  list(): void;
  focusSearch(): void;
}

const placeOf = (target: JumpTarget | null): SettingsTarget | null => (typeof target === "string" ? settingsTarget(target) : target);
const groupIn = (to: SettingsTarget) => (to.row ? (entryById(to.row)?.group ?? groupOf(to.group)) : groupOf(to.group));

/** The group the window is being opened at, when somebody asked for one. */
function groupAsked(): GroupId | null {
  const to = placeOf(useSettingsJump.getState().target);
  return to && groupIn(to);
}

export function useSettings(): SettingsState {
  // The group asked for is there from the first frame, not after the one used last.
  const [group, setGroup] = useState<GroupId>(() => groupAsked() ?? kept().group);
  // A narrow window starts with the list, unless it was asked for a place.
  const [listed, setListed] = useState(true);
  // What was typed while the settings were still loading is searched for.
  const [query, setQuery] = useState(() => useSettingsJump.getState().typed);
  const [flash, setFlash] = useState<string | null>(null);
  const search = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const desktop = inTauri();

  const words = useMemo(() => wordsOf(query), [query]);
  // The settings the words find, and the shortcut commands whose names they find.
  const found = useMemo(() => (words.length > 0 ? withCommands(searchSettings(query, desktop), words) : null), [words, query, desktop]);

  // Where the group on show was scrolled to, written down a moment after the last scroll
  // (and when the window goes). The position is read as it happens: a window that is going
  // away has no scroll position left to read.
  const shown = useRef(group);
  const searching = useRef(false);
  const latest = useRef<number | null>(null);
  useEffect(() => {
    shown.current = group;
    searching.current = found !== null;
  }, [group, found]);
  const flushScroll = useCallback(() => {
    const top = latest.current;
    latest.current = null;
    if (top === null || searching.current) return;
    keep({ scroll: { ...kept().scroll, [shown.current]: Math.round(top) } });
  }, []);
  useEffect(() => {
    const element = main.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      latest.current = element.scrollTop;
      clearTimeout(timer);
      timer = setTimeout(flushScroll, SCROLL_MS);
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      element.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
      flushScroll();
    };
  }, [flushScroll]);
  // A group opens where it was left (the top when it was never scrolled); results scroll as they are.
  const searched = found !== null;
  useLayoutEffect(() => {
    if (!searched && main.current) return scrollBack(main.current, kept().scroll[group] ?? 0);
  }, [group, searched]);

  const show = useCallback(
    (next: GroupId) => {
      flushScroll();
      // Asked again for the group already open: back to its top, as a link to it always did.
      if (next === shown.current) main.current?.scrollTo?.({ top: 0 });
      setGroup(next);
      setListed(false);
      keep({ group: next });
    },
    [flushScroll],
  );

  const ask = useCallback((next: string) => {
    if (useDrafts.getState().found > 0) leave(() => setQuery(next));
    else setQuery(next);
  }, []);

  /** Does what ends in the group `next`. A form in the group on show stays when that is the one. */
  const leaveFor = useCallback((next: GroupId | null, then: () => void) => {
    if (useDrafts.getState().found === 0 && (next === null || next === shown.current)) then();
    else leave(then);
  }, []);

  const pick = useCallback(
    (next: GroupId) =>
      leaveFor(next, () => {
        setQuery("");
        show(next);
      }),
    [leaveFor, show],
  );

  const open = useCallback(
    (id: string) => {
      // A setting's row, or a shortcut command's row in the key editor.
      const group = entryById(id)?.group ?? (commandOfRow(id) ? "shortcuts" : undefined);
      if (!group) return;
      leaveFor(group, () => {
        setQuery("");
        show(group);
        setFlash(id);
      });
    },
    [leaveFor, show],
  );

  // A row (or a card, by its name) is brought to the top of the column once its group is drawn, and marked for a moment.
  // Only the column scrolls: the window around it stays where it is.
  useEffect(() => {
    if (!flash) return;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(entryById(flash) || commandOfRow(flash) ? rowDomId(flash) : sectionId(flash));
      if (!row || !main.current) return;
      // The first row of a card comes with the card's heading, which would be cut off just above it.
      const card = row.closest(".kasten-set-group");
      const from = card?.querySelector("[data-setting]") === row ? card : row;
      scrollToTop(from, main.current, (main.current.querySelector(".kasten-set-head")?.clientHeight ?? 0) + 12);
      // The keyboard goes on from here: at the row's own control.
      focusRow(row);
    });
    const timer = setTimeout(() => setFlash(null), FLASH_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [flash]);

  const focusSearch = useCallback(() => {
    const field = search.current?.querySelector("input");
    field?.focus();
    field?.select();
  }, []);

  const apply = useCallback(
    (to: SettingsTarget) => {
      const group = groupIn(to);
      leaveFor(group, () => {
        if (to.search !== undefined) setQuery(to.search);
        else if (group) setQuery("");
        if (group) {
          show(group);
          // A link opens the group at its top, not where it was left.
          keep({ scroll: { ...kept().scroll, [group]: 0 } });
        }
        if (to.row) setFlash(to.row);
        // A part that is not the first of its group: its card.
        else if (to.group && to.group !== group) setFlash(PARTS[to.group as PartId].title);
        if (to.focusSearch) requestAnimationFrame(focusSearch);
      });
    },
    [leaveFor, show, focusSearch],
  );

  // Opened at a group, a row or a search, by the palette or a link.
  const asked = useSettingsJump((s) => s.target);
  useEffect(() => {
    // Read here: it is taken once, also where a development build runs this twice.
    const { target, typed } = useSettingsJump.getState();
    if (!target) return;
    useSettingsJump.setState({ target: null, typed: "" });
    // A name (from a link, a toast or a menu) is understood here, where the settings are loaded.
    const to = placeOf(target);
    // What was typed since is newer than the place that was asked for: the group waits behind the results.
    if (typed) search.current?.querySelector("input")?.setSelectionRange(typed.length, typed.length);
    if (typed) apply({ group: groupOf(to?.group) ?? undefined, search: typed });
    else if (to) apply(to);
  }, [asked, apply]);

  const list = useCallback(() => {
    flushScroll();
    setListed(true);
  }, [flushScroll]);

  return { group, query, words, found, flash, listed, search, main, setQuery: ask, pick, open, list, focusSearch };
}
