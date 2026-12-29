// What the cards and the board do alike: one tab stop, the arrows, the letters
// that act on a card, and picking several.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import type { ProjectSummary } from "../../../../../lib/vault/project-types";
import { usePrefs } from "../../../../workspace/prefs";
import { howFrom } from "../../../../workspace/store";
import { askToTrash } from "../../../trash/request";
import { togglePin } from "../../hub-actions";
import { HubMenus, type Asked } from "../../HubMenus";
import { PickedBar, TrashMany } from "../../PickedProjects";
import { useCardPicks, type CardAct } from "../../use-card-picks";
import type { ProjectItem } from "../item";
import { addPage, tickStep } from "../step-actions";
import type { WayProps } from "../way-props";

const QUICK: Record<string, "step" | "day" | "status"> = { a: "step", s: "status", d: "day" };

interface Options extends Pick<WayProps, "keys" | "beside" | "actions"> {
  /** The projects in the order they are shown. */
  items: readonly ProjectItem[];
  /** The card a key goes to; null when it is no move. */
  next(key: string, folder: string): string | null;
  /** Keys of this way alone; true when it took the key. */
  own?(event: KeyboardEvent<HTMLElement>, folder: string): boolean;
}

export interface Cards {
  root: RefObject<HTMLDivElement | null>;
  /** The card with the tab stop. */
  active: string | null;
  picked: ReadonlySet<string>;
  pick(folder: string, through?: boolean): void;
  /** The card is about to be drawn elsewhere: the focus goes with it. */
  follow(folder: string): void;
  rootProps: { onFocus(event: FocusEvent<HTMLElement>): void; onKeyDown(event: KeyboardEvent<HTMLElement>): void; "data-picking": true | undefined };
  /** The bar for what is picked, and its menus. */
  bar: ReactNode;
}

export function useCards({ items, next, own, keys, beside, actions }: Options): Cards {
  const root = useRef<HTMLDivElement>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [trashing, setTrashing] = useState<ProjectSummary[] | null>(null);
  const [wanted, setActive] = useState<string | null>(null);
  /** The card that takes the focus once it is drawn. */
  const want = useRef<string | null>(null);
  const byFolder = useMemo(() => new Map(items.map((i) => [i.folder, i])), [items]);
  const order = useMemo(() => items.map((i) => i.folder), [items]);
  const active = wanted !== null && byFolder.has(wanted) ? wanted : (order[0] ?? null);

  const cardOf = (folder: string) => root.current?.querySelector<HTMLElement>(`[data-hit="${CSS.escape(folder)}"]`) ?? null;
  const land = () => {
    const el = want.current === null ? null : cardOf(want.current);
    if (!el) return;
    want.current = null;
    el.focus();
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  useLayoutEffect(land);
  const latest = useRef({ beside, actions });
  latest.current = { beside, actions };
  const focus = useCallback((folder: string) => {
    want.current = folder;
    setActive(folder);
    land();
    // What is beside follows the card.
    if (latest.current.beside !== null && latest.current.beside !== folder) latest.current.actions.peek(folder);
  }, []);

  const spot = (folder: string) => {
    const box = cardOf(folder)?.getBoundingClientRect();
    return { x: (box?.left ?? 0) + 24, y: (box?.top ?? 0) + 40 };
  };
  const act = (kind: CardAct, folders: readonly string[]) => {
    const some = folders.flatMap((f) => byFolder.get(f)?.s ?? []);
    if (some.length === 0) return;
    // One is asked about where a project always is; several in one question.
    if (kind === "trash") return some.length === 1 ? askToTrash(some[0]!.path) : setTrashing(some);
    const bar = root.current?.querySelector(".ui-pickbar")?.getBoundingClientRect();
    setAsked({ kind, projects: some, ...(bar ? { x: bar.left, y: bar.top } : spot(some[0]!.folder)) });
  };
  const pin = (folder: string) => {
    actions.moved();
    togglePin(folder);
  };
  const picks = useCardPicks({ order, next, focus, act, pin });
  const picked = [...picks.picked];

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const folder = event.target instanceof HTMLElement ? event.target.dataset.hit : undefined;
    const item = folder === undefined ? undefined : byFolder.get(folder);
    if (!item || event.nativeEvent.isComposing) return;
    const mod = event.ctrlKey || event.metaKey;
    const plain = !mod && !event.altKey && !event.shiftKey;
    const letter = event.key.toLowerCase();
    const took = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (own?.(event, item.folder)) return took();
    // With nothing picked the letters are for this card, and D is its deadline.
    if (plain && QUICK[letter] && picks.picked.size === 0 && usePrefs.getState().singleKeys) {
      took();
      if (!event.repeat) actions.edit(item.folder, QUICK[letter]);
    } else if (plain && letter === "t" && usePrefs.getState().singleKeys) {
      took();
      if (item.next && !event.repeat) void tickStep(item.next, keys);
    } else if (plain && letter === "n" && usePrefs.getState().singleKeys) {
      took();
      if (!event.repeat) void addPage(item.folder);
    } else if (picks.onKey(event)) return;
    else if (event.key === "Enter") {
      took();
      actions.open(item.folder, howFrom(event));
    } else if (plain && event.key === " ") {
      took();
      if (!event.repeat) actions.peek(beside === item.folder ? null : item.folder);
    } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
      took();
      actions.menu(item.folder, spot(item.folder), null);
    } else if (plain && letter === "p" && usePrefs.getState().singleKeys) {
      took();
      if (event.repeat) return;
      pin(item.folder);
      want.current = item.folder;
      setActive(item.folder);
    } else if (plain) {
      const to = next(event.key, item.folder);
      if (to === null) return; // At an end: the page takes the key on to what is above or below.
      took();
      focus(to);
    }
  };

  return {
    root,
    active,
    picked: picks.picked,
    pick: picks.pick,
    follow: (folder) => {
      want.current = folder;
      setActive(folder);
    },
    rootProps: {
      onKeyDown,
      onFocus: (event) => {
        const folder = event.target instanceof HTMLElement ? event.target.closest("[data-project]")?.getAttribute("data-project") : null;
        if (folder) setActive(folder);
      },
      "data-picking": picked.length > 0 || undefined,
    },
    bar: (
      <>
        <PickedBar count={picked.length} total={order.length} onPickAll={picks.all} onClear={picks.clear} onAsk={(kind) => act(kind, picked)} onPin={() => picked.forEach(pin)} onTrash={() => act("trash", picked)} />
        {asked && <HubMenus asked={asked} onAsk={setAsked} onClose={() => setAsked(null)} />}
        {trashing && <TrashMany projects={trashing} onClose={() => setTrashing(null)} onDone={picks.clear} />}
      </>
    ),
  };
}
