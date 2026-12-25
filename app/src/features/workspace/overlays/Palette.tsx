import "./palette/palette.css";

import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from "react";

import { say } from "../../../lib/say";
import { useShell } from "../../../lib/store";
import { mark } from "../../../lib/trace";
import { withKeysToPage } from "../../../shell/keys-to-page";
import { useDelayed } from "../../../ui/useDelayed";
import type { MeaningApi } from "../../meaning/client";
import { REST_MS } from "../../../ui/usePrefetch";
import { getReady } from "../page/get-ready";
import { usePrefs } from "../prefs";
import { howFrom, type OpenHow } from "../store";
import { ActionList } from "./palette/ActionList";
import { LIST_ID } from "./palette/PaletteHost";
import { PaletteFoot } from "./palette/PaletteFoot";
import { PaletteItem } from "./palette/PaletteItem";
import { keepSearch } from "./palette/rows/searches";
import { usePaletteInput } from "./palette/rows/use-input";
import type { PaletteAction, PaletteRow } from "./palette/types";
import { useChosen } from "./palette/use-chosen";
import { useRoomBeside } from "./palette/use-room";

const PalettePreview = lazy(() => import("./palette/PalettePreview"));

/** A row's height (palette.css), for a step of a whole page. */
const ROW = 36;
/** The number of results is said once typing has rested this long. */
const SAY_MS = 700;

/** A key as the field hands it over: at once, or held until the rows were there. */
export type PaletteKey = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey"> & { repeat?: boolean };

export interface PaletteProps {
  query: string;
  setQuery(query: string): void;
  /** The words picked in the page as the box opened. */
  picked: string | null;
  field: RefObject<HTMLInputElement | null>;
  /** Where the field sends its keys; true for one that was used. */
  press: RefObject<((key: PaletteKey) => boolean) | null>;
  /** The keys pressed before this was loaded, in order. */
  held: RefObject<PaletteKey[]>;
  meaning?: MeaningApi;
}

const itemId = (index: number) => `kasten-palette-row-${index}`;

/** Ctrl+K: open any page, search every word, or run a command. The card and the field are PaletteHost's. */
export function Palette({ query, setQuery, picked, field, press, held, meaning }: PaletteProps) {
  const { groups, pending } = usePaletteInput(query, { picked, meaning });
  const { rows, at, choose, moved, last } = useChosen(groups, query);
  const row = rows[at];
  // What else can be done with a row, in place of the list.
  const [more, setMore] = useState<{ query: string; row: PaletteRow; actions: PaletteAction[]; at: number } | null>(null);
  // Typing goes back to the list.
  const acting = more?.query === query ? more : null;
  // An Enter that came before the answer: it waits for that rather than make a page of the words.
  const [wanted, setWanted] = useState<{ query: string; how: OpenHow } | null>(null);
  const [left, setLeft] = useState(() => held.current);
  const list = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const dim = useDelayed(pending, 200, 0);
  const room = useRoomBeside();
  const beside = usePrefs((s) => s.palettePreview);
  const close = () => useShell.getState().setPalette(false);

  const run = (what: PaletteRow, how: OpenHow) => {
    if (what.fill !== undefined) setQuery(what.fill);
    if (!what.stay) {
      if (!what.quiet) keepSearch(query);
      close();
    }
    if (what.stay) what.run(how);
    else withKeysToPage(() => what.run(how), what.path !== undefined);
  };
  const act = (action: PaletteAction | undefined) => {
    if (!action) return;
    close();
    withKeysToPage(action.run, false);
  };
  const showMore = (what: PaletteRow | undefined) => {
    const actions = what?.actions?.() ?? [];
    if (what && actions.length > 0) setMore({ query, row: what, actions, at: 0 });
  };

  const count = acting ? acting.actions.length : rows.length;
  const now = acting ? acting.at : at;
  const goTo = (index: number) => {
    if (count === 0) return;
    if (acting) setMore({ ...acting, at: index });
    else choose(index);
    // The names over the first rows come into view with them.
    if (index === 0) list.current?.scrollTo?.({ top: 0 });
    else list.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView?.({ block: "nearest" });
  };
  /** One row on, round the ends; a key held down stops there. */
  const step = (by: 1 | -1, repeat = false) => {
    const next = now + by;
    if (next >= 0 && next < count) goTo(next);
    else if (!repeat) goTo(by > 0 ? 0 : count - 1);
  };
  const page = (by: 1 | -1) => goTo(Math.max(0, Math.min(count - 1, now + by * Math.max(1, Math.floor((list.current?.clientHeight ?? 0) / ROW) - 1))));

  const onKey = (key: PaletteKey): boolean => {
    const plain = !key.shiftKey && !key.ctrlKey && !key.metaKey && !key.altKey;
    switch (key.key) {
      case "ArrowDown":
        step(1, key.repeat);
        return true;
      case "ArrowUp":
        step(-1, key.repeat);
        return true;
      case "PageDown":
        page(1);
        return true;
      case "PageUp":
        page(-1);
        return true;
      case "Enter":
        if (key.repeat) return true;
        if (acting) act(acting.actions[acting.at]);
        else if (pending && (!row || last)) setWanted({ query, how: howFrom(key) });
        else if (row) run(row, howFrom(key));
        return true;
      case "Tab":
        if (acting) setMore(null);
        // Shift+Tab goes to the buttons at the foot.
        else if (!plain) return false;
        else showMore(row);
        return true;
      case "Escape":
        if (!acting) return false;
        setMore(null);
        return true;
      case "ArrowLeft":
        if (!acting || !plain) return false;
        setMore(null);
        return true;
      default:
        return false;
    }
  };

  // The held keys, each once the one before it is drawn; a key pressed meanwhile waits its turn.
  useLayoutEffect(() => {
    press.current = left.length > 0 ? (key) => (setLeft((was) => [...was, key]), true) : onKey;
  });
  const done = useRef<PaletteKey | null>(null);
  useEffect(() => {
    const next = left[0];
    if (!next || done.current === next) return;
    done.current = next;
    onKey(next);
    setLeft((was) => was.slice(1));
  });
  useEffect(
    () => () => {
      press.current = null;
    },
    [press],
  );

  useEffect(() => {
    if (!wanted || (wanted.query === query && pending && (!row || last))) return;
    setWanted(null);
    if (wanted.query === query && row) run(row, wanted.how);
  });

  // The field is drawn by the host, so what it points at is told to it here.
  useLayoutEffect(() => {
    const input = field.current;
    if (count > 0) input?.setAttribute("aria-activedescendant", itemId(now));
    else input?.removeAttribute("aria-activedescendant");
  }, [field, count, now]);

  useEffect(() => {
    mark("palette:drawn");
  }, [rows]);

  // New words start at the top of what they find. What comes later for the same
  // words may stand above the chosen row, which then keeps its place on screen.
  const stood = useRef<{ query: string; key: string; top: number } | null>(null);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || acting) return;
    const el = box.querySelector<HTMLElement>('[aria-selected="true"]');
    const before = stood.current;
    if (before && before.query !== query) box.scrollTop = 0;
    else if (before && el && moved && row?.key === before.key && el.offsetTop !== before.top) box.scrollTop += el.offsetTop - before.top;
    stood.current = { query, key: row?.key ?? "", top: el?.offsetTop ?? 0 };
  });

  useEffect(() => {
    if (!query.trim() || pending || acting) return;
    const timer = setTimeout(() => say(rows.length === 0 ? "Nothing found" : rows.length === 1 ? "1 result" : `${rows.length} results`, { about: "palette" }), SAY_MS);
    return () => clearTimeout(timer);
  }, [query, pending, acting, rows.length]);

  // What Enter would open is got ready once the arrows or the typing rest on it.
  const next = row?.path;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => void getReady(next), REST_MS);
    return () => clearTimeout(timer);
  }, [next]);

  const indexUnder = (event: MouseEvent): number | null => {
    const el = (event.target as Element).closest<HTMLElement>("[data-index]");
    return el ? Number(el.dataset.index) : null;
  };
  // A list that changes under a mouse at rest sends a move too: only a new spot is one.
  const onMove = (event: MouseEvent) => {
    const was = pointer.current;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (!was || (was.x === event.clientX && was.y === event.clientY)) return;
    const index = indexUnder(event);
    if (index === null || (index === now && (acting || moved))) return;
    if (acting) setMore({ ...acting, at: index });
    else choose(index);
  };
  const onPick = (event: MouseEvent) => {
    const index = indexUnder(event);
    if (index === null || event.button === 2) return;
    if (acting) act(acting.actions[index]);
    else if (rows[index]) run(rows[index], howFrom(event));
    field.current?.focus();
  };

  let index = 0;
  return (
    <>
      <div className="kasten-palette-body">
        <div
          ref={list}
          id={LIST_ID}
          className="kasten-palette-results"
          role="listbox"
          aria-label={acting ? `What to do with ${acting.row.label}` : "Results"}
          aria-busy={pending || undefined}
          data-stale={dim && !acting ? "true" : undefined}
          onMouseMove={onMove}
          // The field keeps the focus.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onPick}
          onAuxClick={onPick}
          onContextMenu={(e) => {
            e.preventDefault();
            const under = indexUnder(e);
            if (acting || under === null) return;
            choose(under);
            showMore(rows[under]);
          }}
        >
          {acting ? (
            <ActionList row={acting.row} actions={acting.actions} at={acting.at} itemId={itemId} />
          ) : (
            groups.map((group) => {
              const from = index;
              index += group.rows.length;
              return group.rows.length === 0 ? null : (
                <div key={group.id} role="group" aria-label={group.name ?? undefined} className="kasten-palette-group">
                  {group.name && (
                    <div className="kasten-palette-heading" aria-hidden="true">
                      {group.name}
                    </div>
                  )}
                  {group.rows.map((one, i) => (
                    <PaletteItem key={one.key} row={one} index={from + i} id={itemId(from + i)} chosen={from + i === at} />
                  ))}
                </div>
              );
            })
          )}
          {!acting && rows.length === 0 && !pending && <p className="kasten-palette-none">Nothing found</p>}
        </div>
        {room && beside && (
          <Suspense fallback={<div className="kasten-palette-preview" />}>
            <PalettePreview row={acting?.row ?? row} />
          </Suspense>
        )}
      </div>
      <PaletteFoot
        acting={acting !== null}
        more={row?.actions !== undefined}
        commands={query.startsWith(">")}
        keeping={query.trimStart().startsWith("+")}
        onCommands={() => {
          setQuery(query.startsWith(">") ? query.slice(1).trimStart() : `>${query.replace(/^\s*[+#]/, "")}`);
          field.current?.focus();
        }}
        preview={room ? beside : null}
        onPreview={() => {
          usePrefs.getState().set({ palettePreview: !beside });
          field.current?.focus();
        }}
      />
    </>
  );
}
