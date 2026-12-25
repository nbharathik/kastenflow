// The highlights on a page kept from the web, listed in the Details panel: a
// click or Enter goes to the words and opens the highlight there (its colour,
// comment and the rest). One whose words are no longer on the page opens where
// it stands, and can be put back on the words selected.

import "./annotations.css";

import { useMemo, useState, type RefObject } from "react";

import type { HighlightColor } from "../../lib/vault/source-types";
import { giveFocus } from "../../ui/place";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { ErrorLine } from "../../ui/States";
import { useListKeys } from "../../ui/useListKeys";
import { Wait } from "../../ui/Wait";
import { colorOf } from "../sources/colors";
import { brief } from "./brief";
import { ColorFilter, HighlightRow, LONG_ROW, MANY_ROWS } from "./HighlightRow";
import { useSelectedWords, type SelectionEditor } from "./use-selected-words";
import { MOST_HIGHLIGHT, type HighlightsModel } from "./use-text-highlights";

interface Props {
  model: HighlightsModel;
  editor: RefObject<SelectionEditor | null>;
  ready: number;
}

const NO_COLORS: ReadonlySet<HighlightColor> = new Set();

export function HighlightsSection({ model, editor, ready }: Props) {
  const words = useSelectedWords(editor, ready, MOST_HIGHLIGHT);
  const { placed, error } = model;
  const [only, setOnly] = useState(NO_COLORS);
  // In the order of the page; those that lost their words come last.
  const all = useMemo(() => [...(placed ?? [])].sort((a, b) => (a.range?.from ?? Infinity) - (b.range?.from ?? Infinity) || 0), [placed]);
  const colors = useMemo(() => all.map((p) => colorOf(p.highlight.color)), [all]);
  const byId = useMemo(() => new Map(all.map((p) => [p.highlight.id, p])), [all]);
  const ids = useMemo(() => all.filter((p) => only.size === 0 || only.has(colorOf(p.highlight.color))).map((p) => p.highlight.id), [all, only]);
  const keys = useListKeys({
    rows: ids,
    peek: model.opened?.id ?? model.current,
    onOpen: (id) => {
      const item = byId.get(id);
      if (!item) return;
      // Showing the words takes the focus into the text; the popup goes back to this row.
      const list = document.activeElement;
      const there = model.show(item);
      if (list instanceof HTMLElement) giveFocus(list);
      model.open(id, undefined, there ? undefined : (document.getElementById(keys.domId(id)) ?? undefined));
    },
    actions: { trash: ([id]) => id !== undefined && void model.remove(id) },
    textOf: (id) => byId.get(id)?.highlight.anchor.quote ?? "",
  });
  const row = (id: string) => {
    const item = byId.get(id);
    if (!item) return null;
    const { highlight: h, range } = item;
    const place = range ? (h.card ? "Card" : undefined) : `Not on the page any more${h.card ? " · Card" : ""}`;
    return (
      <HighlightRow key={id} id={id} text={h.anchor.quote} color={colorOf(h.color)} comment={h.comment} place={place}>
        {!range && (
          <button type="button" className="kasten-panel-button" disabled={!words} title={words ? `Move it to “${brief(words.quote, 40)}”` : "Select the words it belongs to first"} onClick={() => words && void model.attach(h.id, words)}>
            Attach here
          </button>
        )}
      </HighlightRow>
    );
  };
  const long = ids.length > MANY_ROWS;

  return (
    <section className="kasten-panel-section" aria-label="Highlights">
      <h3 className="kasten-panel-label">
        <span>
          Highlights <span className="kasten-panel-count">{all.length}</span>
        </span>
        <ColorFilter colors={colors} only={only} onOnly={setOnly} />
      </h3>
      {error ? (
        <ErrorLine message={`The highlights could not be read: ${error}`} safe="They are still in the vault." onRetry={model.again} />
      ) : !placed ? (
        <Wait className="kasten-panel-empty" label="Reading the highlights" />
      ) : all.length === 0 ? (
        <p className="kasten-panel-empty">Select words on this page to highlight them.</p>
      ) : ids.length === 0 ? (
        <p className="kasten-panel-empty">None in this colour.</p>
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
    </section>
  );
}
