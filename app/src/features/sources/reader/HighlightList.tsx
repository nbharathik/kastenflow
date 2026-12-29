// The reader's side list: the source's highlights in reading order, each with
// its colour, words, comment, page and card. A click or Enter goes to one, Del
// takes it away (with Undo), and one drags onto a board as its card.

import "../colors.css";
import "./reader-marks.css";

import { useCallback, useMemo, useState, type DragEvent } from "react";

import { pdfLink } from "../../../lib/kasten-links";
import type { HighlightColor } from "../../../lib/vault/source-types";
import type { Highlight } from "../../../lib/vault/types";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { SideEdge } from "../../../ui/SideEdge";
import { useListKeys } from "../../../ui/useListKeys";
import { ColorFilter, HighlightRow, LONG_ROW, MANY_ROWS } from "../../annotations/HighlightRow";
import { wholeOf } from "../../annotations/target";
import { dragHighlights } from "../../workspace/drag";
import { colorOf } from "../colors";
import { rootOf, useSources, useSourceTitle } from "../store";
import { readingOrder, type Begins } from "./reading-order";

/** Every highlight once, a passage over several pages with all its words. */
export function wholes(list: readonly Highlight[]): Highlight[] {
  const parts = new Map<string, Highlight[]>();
  for (const h of list) {
    const those = parts.get(rootOf(h));
    if (those) those.push(h);
    else parts.set(rootOf(h), [h]);
  }
  return [...parts.values()].flatMap((those) => wholeOf(those) ?? []);
}

interface Props {
  source: string;
  highlights: readonly Highlight[];
  /** Where on its page each begins, where that is known. */
  begins?: Begins;
  onPick(highlight: Highlight): void;
  /** The one gone to last, or whose popup is open. */
  current?: string | null;
}

const NO_COLORS: ReadonlySet<HighlightColor> = new Set();

export function HighlightList({ source, highlights, begins, onPick, current = null }: Props) {
  const [only, setOnly] = useState(NO_COLORS);
  const all = useMemo(() => readingOrder(wholes(highlights), begins), [highlights, begins]);
  const colors = useMemo(() => all.map((h) => colorOf(h.color)), [all]);
  const byId = useMemo(() => new Map(all.map((h) => [h.id, h])), [all]);
  const ids = useMemo(() => all.filter((h) => only.size === 0 || only.has(colorOf(h.color))).map((h) => h.id), [all, only]);
  const shown = highlights.find((h) => h.id === current);
  const keys = useListKeys({
    rows: ids,
    peek: shown ? rootOf(shown) : null,
    onOpen: (id) => {
      const h = byId.get(id);
      if (h) onPick(h);
    },
    actions: { trash: ([id]) => id !== undefined && void useSources.getState().remove(source, id) },
    textOf: (id) => byId.get(id)?.text ?? "",
  });
  // Onto a board it goes as its card, made if need be; into a page as a quotation.
  const title = useSourceTitle(source);
  const unread = useSources((s) => s.problems[source] !== undefined);
  const onDrag = useCallback(
    (event: DragEvent, id: string) => {
      const h = byId.get(id);
      if (h) dragHighlights(event, [{ source, id, text: h.text, from: `${title}, p. ${h.page}`, link: pdfLink(source, h.page, id) }]);
    },
    [source, title, byId],
  );
  const row = (id: string) => {
    const h = byId.get(id);
    return h && <HighlightRow key={id} id={id} text={h.text} color={colorOf(h.color)} comment={h.comment} place={`Page ${h.page}${h.card ? " · Card" : ""}`} onDrag={onDrag} />;
  };
  const long = ids.length > MANY_ROWS;

  return (
    <aside className="kasten-reader-list" aria-label="Highlights in this PDF">
      <div className="kasten-reader-list-scroll">
        <div className="kasten-reader-list-head">
          <span>
            Highlights {!unread && <span className="kasten-reader-list-count">{all.length}</span>}
          </span>
          <ColorFilter colors={colors} only={only} onOnly={setOnly} />
        </div>
        {all.length === 0 ? (
          <p className="kasten-reader-list-empty">{unread ? "They cannot be read." : "Select text on a page to highlight it."}</p>
        ) : ids.length === 0 ? (
          <p className="kasten-reader-list-empty">None in this colour.</p>
        ) : (
          <RowList label="Highlights" keys={keys} size="nav" className={long ? "is-long" : ""}>
            {long ? (
              <RowWindow ids={ids} height={LONG_ROW}>
                {row}
              </RowWindow>
            ) : (
              ids.map(row)
            )}
          </RowList>
        )}
      </div>
      <SideEdge of="highlights" label="Resize the list of highlights" edge="left" min={220} max={560} rest={320} />
    </aside>
  );
}
