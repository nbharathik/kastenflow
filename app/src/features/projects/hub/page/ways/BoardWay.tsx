// The projects on a board by status. A card is dragged to another column, or
// goes there with Shift and an arrow: one change to the project's page, with
// one Undo. What is archived does not stand on it.

import "./ways.css";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Icon } from "../../../../../ui/Icon";
import { StatusMark } from "../../../../../ui/StatusMark";
import { say } from "../../../../../lib/say";
import { useCardDrag } from "../../../../tags/views/kanban/use-drag";
import { usePrefs } from "../../../../workspace/prefs";
import { changeProjectState } from "../../../state/state-actions";
import { pageOf } from "../../hub-actions";
import type { WayProps } from "../way-props";
import { Card, STATUS_MARKS } from "./Card";
import { columnBeside, columnsOf, statusWord } from "./columns";
import { stepTo } from "./steps";
import { useCards } from "./use-cards";

/** A card is held where it was put at most this long after its page is written. */
const LET_GO_MS = 1500;
const NONE: ReadonlyMap<string, string> = new Map();

export function BoardWay({ items, today, now, keys, beside, actions }: WayProps) {
  const pins = usePrefs((s) => s.pinnedProjects);
  const pinned = useMemo(() => new Set(pins), [pins]);
  /** Cards on their way: they stand where they were put until their pages say so. */
  const [moving, setMoving] = useState(NONE);
  const columns = useMemo(() => columnsOf(items, moving, today), [items, moving, today]);
  const shown = useMemo(() => columns.flatMap((c) => c.items), [columns]);
  const hint = useId();

  const arrived = useCallback((folder: string) => setMoving((was) => (was.has(folder) ? new Map([...was].filter(([f]) => f !== folder)) : was)), []);
  // The page says it now: from here on the card follows the page, Undo included.
  useEffect(() => {
    for (const item of items) if (moving.get(item.folder) === statusWord(item, today)) arrived(item.folder);
  }, [items, moving, arrived, today]);

  const move = (folder: string, to: string) => {
    const item = items.find((i) => i.folder === folder);
    const column = columns.find((c) => c.id === to);
    if (!item || !column?.status || columns.find((c) => c.items.includes(item)) === column) return;
    actions.moved();
    setMoving((was) => new Map(was).set(folder, to));
    cards.follow(folder);
    void changeProjectState(pageOf(item.s), { status: column.status }).then((done) => {
      // Its page says it within a moment; should it not, the card goes where the page says.
      if (done) setTimeout(() => arrived(folder), LET_GO_MS);
      else arrived(folder);
    });
  };
  const latest = useRef(move);
  useLayoutEffect(() => {
    latest.current = move;
  });

  const cards = useCards({
    items: shown,
    keys,
    beside,
    actions,
    next: (key, folder) => stepTo(columns.map((c) => c.items.map((i) => i.folder)), folder, key, true),
    own: (event, folder) => {
      if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return false;
      const from = columns.find((c) => c.items.some((i) => i.folder === folder));
      const to = from && columnBeside(columns, from.id, event.key === "ArrowLeft" ? -1 : 1);
      if (!to) say("No column on that side", { about: "board" });
      else move(folder, to.id);
      return true;
    },
  });
  const { press } = useCardDrag(cards.root, {
    carries: (folder) => [folder],
    // The columns are sorted: there is no place between two cards to choose.
    free: () => false,
    own: () => null,
    drop: ([folder], to) => void (folder && latest.current(folder, to)),
  });
  return (
    <div ref={cards.root} className="kasten-pboard" role="group" aria-label="Projects by status" {...cards.rootProps}>
      <span id={hint} hidden>
        Shift with the left or right arrow moves it to another status.
      </span>
      <div className="kasten-pboard-columns" data-board>
        {columns.map((column) => (
          <section key={column.id} className="kasten-pboard-column" aria-label={`${column.id}, ${column.items.length}`} data-column={column.id} data-refuses={column.status ? undefined : ""} onPointerDown={(event) => event.pointerType !== "touch" && press(event)}>
            <h2 className="kasten-pcards-head">
              {STATUS_MARKS[column.id] ? <StatusMark status={STATUS_MARKS[column.id]!} label="" /> : <Icon name="folder" className="size-3.5" />}
              {column.id} <span>{column.items.length}</span>
            </h2>
            <div className="kasten-pboard-cards" role="list">
              {column.items.map((item) => (
                <Card
                  key={item.folder}
                  item={item}
                  today={today}
                  now={now}
                  keys={keys}
                  tab={item.folder === cards.active}
                  pinned={pinned.has(item.folder)}
                  picked={cards.picked.has(item.folder)}
                  beside={beside === item.folder}
                  actions={actions}
                  onPick={cards.pick}
                  hint={hint}
                />
              ))}
              {column.items.length === 0 && <p className="kasten-pboard-none">{column.status ? "Drop a project here" : ""}</p>}
            </div>
          </section>
        ))}
      </div>
      {cards.bar}
    </div>
  );
}
