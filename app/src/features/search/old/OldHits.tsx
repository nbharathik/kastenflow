// "In old versions": text that was in a page once and is not any more, under
// what the search finds in the pages as they are. Enter shows the version
// that still has it; Restore puts it back.

import { useMemo, useState } from "react";

import type { OldText, Span } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { useListKeys, type ListGroup, type OpenEvent } from "../../../ui/useListKeys";
import { openHistoryBefore } from "../../panel/panel-store";
import { copyText } from "../../references/copy";
import { howFrom, useWorkspace } from "../../workspace/store";
import { OldPage } from "./OldPage";
import { restoreOld } from "./restore";
import { useOldHits } from "./use-old-hits";
import { excerptOf, removedWords } from "./words";

const GROUP = "old-versions";
const idOf = (hit: OldText, at: number) => `${hit.commit}:${at}`;

function Lit({ text, marks }: { text: string; marks: readonly Span[] }) {
  const parts = marks.map(([from, to], i) => (
    <span key={from}>
      {text.slice(i === 0 ? 0 : marks[i - 1]![1], from)}
      <mark className="rounded-[3px] bg-accent/15 px-px text-inherit">{text.slice(from, to)}</mark>
    </span>
  ));
  return (
    <>
      {parts}
      {text.slice(marks.at(-1)?.[1] ?? 0)}
    </>
  );
}

/** Opens the page with its history at the version that still has the text. */
function openAt(hit: OldText, event: OpenEvent): void {
  const how = howFrom(event);
  // The side stack has no history beside its pages.
  useWorkspace.getState().openPath(hit.path, how === "stack" ? "right" : how);
  openHistoryBefore(hit.path, hit.commit);
}

export function OldHits({ query }: { query: string }) {
  const { hits, state, error, again } = useOldHits(query);
  const [shown, setShown] = useState<OldText | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(hits.map((hit, i) => [idOf(hit, i), hit])), [hits]);
  const rows = useMemo<ListGroup[]>(() => [{ id: GROUP, items: [...byId.keys()] }], [byId]);
  const keys = useListKeys({
    rows,
    onOpen: (id, event) => {
      const hit = byId.get(id);
      if (hit?.gone) setShown(hit);
      else if (hit) openAt(hit, event);
    },
    textOf: (id) => byId.get(id)?.text ?? "",
  });
  const restore = async (hit: OldText) => {
    if (busy) return;
    setBusy(true);
    if (await restoreOld(hit)) again();
    setBusy(false);
  };

  if (!state?.on || !query.trim()) return null;
  return (
    <section aria-label="In old versions">
      {!state.ready && (
        <p role="status" className="px-2 py-1.5 text-12 text-muted">
          Old versions are read while the app rests: {state.total > 0 ? Math.floor((state.read / state.total) * 100) : 0} %
        </p>
      )}
      {error !== null && <p className="px-2 py-1.5 text-12 text-muted">Old versions could not be searched: {error}</p>}
      {hits.length > 0 && (
        <RowList label="In old versions" keys={keys} still>
          <RowGroup id={GROUP} name="In old versions">
            {[...byId].map(([id, hit]) => {
              const line = excerptOf(hit);
              return (
                <Row
                  key={id}
                  id={id}
                  title={line.text}
                  mark={<Icon name="history" className="size-4 text-muted" />}
                  detail={[hit.title, hit.gone ? "page is gone" : null, removedWords(hit)].filter(Boolean).join(" · ")}
                  actions={
                    <>
                      <IconButton icon="copy" size="sm" label="Copy the text" onClick={() => void copyText(hit.text, "Copied the text")} />
                      <IconButton icon="restore" size="sm" label={hit.gone ? "Restore the page" : "Restore into the page"} onClick={() => void restore(hit)} />
                    </>
                  }
                >
                  <Lit {...line} />
                </Row>
              );
            })}
          </RowGroup>
        </RowList>
      )}
      {shown && (
        <OldPage
          hit={shown}
          onClose={() => setShown(null)}
          onRestore={() => {
            setShown(null);
            void restore(shown);
          }}
        />
      )}
    </section>
  );
}
