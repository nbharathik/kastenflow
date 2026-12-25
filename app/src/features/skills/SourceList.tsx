// Pages and decks to pick from, under a search: the arrows move while the
// focus stays in the field, Enter or a click picks.

import { useMemo } from "react";

import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { useListField, useListKeys } from "../../ui/useListKeys";
import type { Source } from "./pages";

interface Props {
  label: string;
  find: string;
  sources: readonly Source[];
  query: string;
  onQuery: (query: string) => void;
  picked: ReadonlySet<string>;
  onPick: (path: string) => void;
}

export function SourceList({ label, find, sources, query, onQuery, picked, onPick }: Props) {
  const rows = useMemo(() => sources.map((s) => s.path), [sources]);
  const keys = useListKeys({ rows, onOpen: onPick });
  const field = useListField(keys);
  return (
    <div className="kasten-skill-list">
      <SearchField value={query} onChange={onQuery} placeholder={find} input={{ ...field, autoFocus: true }} />
      <div className="kasten-skill-scroll">
        <RowList label={label} keys={keys} as="listbox" still={query !== ""}>
          {sources.map((s) => (
            <Row
              key={s.path}
              id={s.path}
              title={s.title}
              mark={<Icon name={picked.has(s.path) ? "check" : s.kind === "deck" ? "present" : "page"} className={`size-4${picked.has(s.path) ? " text-accent" : ""}`} />}
              facts={[picked.has(s.path) && <span key="picked">Picked</span>, s.kind === "deck" && <span key="deck">Deck</span>]}
            />
          ))}
        </RowList>
        {sources.length === 0 && <p className="px-4 py-3 text-13 text-muted">{query ? "Nothing has that name." : "There are no pages yet."}</p>}
      </div>
    </div>
  );
}
