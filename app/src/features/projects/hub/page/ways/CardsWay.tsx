// The projects as cards: what each is about, its next step, and the last
// things worked on in pictures. A long page leaves what is off the screen to
// the browser (`content-visibility`), and pictures are read near the screen.

import "./ways.css";

import { useMemo } from "react";

import { usePrefs } from "../../../../workspace/prefs";
import { columnsFor } from "../../hub-keys";
import type { WayProps } from "../way-props";
import { Card } from "./Card";
import { rowsOf, stepTo } from "./steps";
import { useCards } from "./use-cards";

export function CardsWay({ groups, group, today, now, keys, beside, actions }: WayProps) {
  const pins = usePrefs((s) => s.pinnedProjects);
  const pinned = useMemo(() => new Set(pins), [pins]);
  const shown = useMemo(() => groups.filter((g) => g.items.length > 0), [groups]);
  // A project with two tags stands in two groups; the keys go by the first.
  const items = useMemo(() => [...new Map(shown.flatMap((g) => g.items.map((i) => [i.folder, i] as const))).values()], [shown]);
  const columns = () => {
    const grid = cards.root.current?.querySelector(".kasten-pcards-grid");
    return grid ? columnsFor(getComputedStyle(grid).gridTemplateColumns, grid.clientWidth) : 1;
  };
  const cards = useCards({
    items,
    keys,
    beside,
    actions,
    next: (key, folder) => stepTo(rowsOf(shown.map((g) => g.items.map((i) => i.folder)), columns()), folder, key, false),
  });
  return (
    <div ref={cards.root} className="kasten-pcards" role="group" aria-label="Projects as cards" {...cards.rootProps}>
      {shown.map((g) => (
        <section key={g.id} aria-label={g.name || "Projects"}>
          {group !== "none" && (
            <h2 className="kasten-pcards-head">
              {g.name} <span>{g.items.length}</span>
            </h2>
          )}
          <div className="kasten-pcards-grid" role="list">
            {g.items.map((item) => (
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
              />
            ))}
          </div>
        </section>
      ))}
      {cards.bar}
    </div>
  );
}
