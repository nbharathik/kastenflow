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
import { findIn } from "./data";

/** The search waits for a pause in the typing. */
const WAIT_MS = 150;
/** The vault's search does not know projects: enough is asked for that this one's pages are among it. */
const ASKED = 100;
const NOTHING: readonly Hit[] = [];

export function Find({ parts, folder }: { parts: ProjectParts; folder: string }) {
  const client = useWorkspace((s) => s.client);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly Hit[]>(NOTHING);
  const text = query.trim();
  useEffect(() => {
    if (!client || !text) return setHits(NOTHING);
    let live = true;
    const timer = setTimeout(() => {
      client.search(text, ASKED).then(
        (found) => live && setHits(found),
        // The names are found all the same.
        () => live && setHits(NOTHING),
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, text]);
  const found = useMemo(() => findIn(parts, hits, folder, text), [parts, hits, folder, text]);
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
    </DashCard>
  );
}
