// The Find in this project section: one search over its pages, cards,
// whiteboards, decks and diagrams, by name and by the text of its pages. ↑ and
// ↓ go through what is found while the letters go on into the field.

import { useEffect, useMemo, useState } from "react";

import type { Hit } from "../../../lib/vault/types";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { SearchField } from "../../../ui/SearchField";
import { useListField, useListKeys } from "../../../ui/useListKeys";
import { DashCard, DashEmpty } from "../../dashboard/DashCard";
import { howFrom, useWorkspace } from "../../workspace/store";
import type { ProjectParts } from "../project-data";
import { findIn, MOST_FOUND } from "./data";

/** The search waits for a pause in the typing. */
const WAIT_MS = 150;
/** The vault's search does not know projects: enough is asked for that this one's pages are among it. */
const ASKED = 100;
const NOTHING: readonly Hit[] = [];

/** What the search did not look at or does not show, in one quiet line. */
function leftOut(more: number, cut: boolean, failed: boolean): string {
  const said = [
    more > 0 ? `${more} more ${more === 1 ? "is" : "are"} not shown.` : "",
    failed ? "The text of the pages could not be searched, only names." : cut ? `The text was looked for in the vault’s ${ASKED} best matches, so a page may be missing.` : "",
    "PDFs belong to no project and are not searched here.",
  ];
  return said.filter(Boolean).join(" ");
}

export function Find({ parts, folder }: { parts: ProjectParts; folder: string }) {
  const client = useWorkspace((s) => s.client);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly Hit[]>(NOTHING);
  const [failed, setFailed] = useState(false);
  const text = query.trim();
  useEffect(() => {
    if (!client || !text) return setHits(NOTHING);
    let live = true;
    const timer = setTimeout(() => {
      client.search(text, ASKED).then(
        (found) => {
          if (!live) return;
          setHits(found);
          setFailed(false);
        },
        // The names are found all the same.
        () => {
          if (!live) return;
          setHits(NOTHING);
          setFailed(true);
        },
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, text]);
  const all = useMemo(() => findIn(parts, hits, folder, text), [parts, hits, folder, text]);
  const found = useMemo(() => all.slice(0, MOST_FOUND), [all]);
  const rows = useMemo(() => found.map((f) => f.path), [found]);
  const keys = useListKeys({ rows, onOpen: (path, event) => useWorkspace.getState().openPath(path, howFrom(event)) });
  const field = useListField(keys);
  return (
    <DashCard title="Find in this project" icon="search">
      <SearchField value={query} onChange={setQuery} placeholder="Find in this project" input={field} />
      {text !== "" && found.length === 0 && <DashEmpty>Nothing in this project matches.</DashEmpty>}
      <RowList label="Found in this project" keys={keys} as="listbox" size="nav" still className={found.length > 0 ? "mt-1" : ""}>
        {found.map((f) => (
          <Row key={f.path} id={f.path} title={f.title} mark={<IconOrEmoji icon={f.icon} />} facts={f.kind} detail={f.around ?? undefined} />
        ))}
      </RowList>
      {text !== "" && <p className="mt-1 text-12 text-muted">{leftOut(all.length - found.length, hits.length >= ASKED, failed)}</p>}
    </DashCard>
  );
}
