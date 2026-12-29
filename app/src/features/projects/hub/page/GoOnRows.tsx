// "Go on": the last places the person was working in, with their words. Enter
// opens one at the spot. At most three, and nothing where there is none.

import "../hub-rows.css";

import { useMemo } from "react";

import { useToday } from "../../../../lib/use-today";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Row } from "../../../../ui/Row";
import { RowList } from "../../../../ui/RowList";
import { useListKeys } from "../../../../ui/useListKeys";
import { lineIcon } from "../../../../ui/glyph";
import { howFrom } from "../../../workspace/store";
import { agoShort } from "../hub-text";
import { useGoOn } from "./go-on";
import { crossTo, useEntered, wayOut } from "./sections";
import { useHeldOrder } from "./use-held-order";

const MOST = 3;

export function GoOnRows() {
  const places = useGoOn();
  // Read again as the day turns; "2 h ago" is as of the last change.
  const today = useToday();
  const now = useMemo(() => Date.now(), [places, today]);
  const byPath = useMemo(() => new Map(places.map((p) => [p.path, p])), [places]);
  const next = useMemo(() => (places.length > 0 ? [{ id: "on", items: places.slice(0, MOST).map((p) => p.path) }] : []), [places]);
  const there = useMemo(() => (path: string) => byPath.has(path), [byPath]);
  const held = useHeldOrder(next, "on", there);
  const rows = useMemo(() => (held.groups[0]?.items ?? []).slice(0, MOST), [held.groups]);
  const list = useListKeys({ rows, onOpen: (path, event) => byPath.get(path)?.open(howFrom(event)), textOf: (path) => byPath.get(path)?.title ?? "" });
  useEntered(list);
  if (rows.length === 0) return null;
  return (
    <section
      className="kasten-hub-section"
      aria-label="Go on"
      data-section="on"
      {...held.box}
      onKeyDown={(event) => {
        const by = event.defaultPrevented ? null : wayOut(list, event.key);
        const root = event.currentTarget.closest<HTMLElement>(".kasten-hub");
        if (by !== null && event.target === list.el && root && crossTo(root, event.currentTarget, by)) event.preventDefault();
      }}
    >
      <h2 className="kasten-hub-head">Go on</h2>
      <RowList label="Go on where you were" keys={list}>
        {rows.map((path) => {
          const place = byPath.get(path);
          return (
            place && (
              <Row key={path} id={path} title={place.title} className="kasten-prow" mark={<IconOrEmoji icon={place.icon ?? lineIcon("page")} />}>
                <span className="kasten-need-cells">
                  <span className="kasten-prow-title">{place.title}</span>
                  <span className="kasten-on-where" title={place.where}>
                    {place.where}
                  </span>
                  <span className="kasten-prow-cell">{agoShort(place.at, now)}</span>
                </span>
              </Row>
            )
          );
        })}
      </RowList>
    </section>
  );
}
