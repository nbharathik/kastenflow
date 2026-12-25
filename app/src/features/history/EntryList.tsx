// A history as a list by day: arrows move, Enter shows a version, and while
// one shows the arrows go from version to version. Only the rows in view are
// drawn once there are many.

import "./history.css";

import { useCallback, useMemo, useState } from "react";

import type { VaultClient } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { useListKeys } from "../../ui/useListKeys";
import { groupByDay } from "../review/group";
import { savesOf, type Entry } from "./entries";
import { didText, ENTRY_HEIGHT, EntryRow } from "./EntryRow";

export interface EntryListProps {
  /** What the list is, for screen readers. */
  label: string;
  entries: readonly Entry[];
  /** To count how much each changed: the page they are of. */
  client?: VaultClient;
  path?: string;
  /** The entry that shows now, and what shows another or none. */
  shown: string | null;
  onShow: (entry: Entry | null) => void;
  /** Older ones can be asked for. */
  onOlder?: () => void;
  busy?: boolean;
}

export function EntryList({ label, entries, client, path, shown, onShow, onOlder, busy = false }: EntryListProps) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(shown?.includes("/") ? [shown.slice(0, shown.indexOf("/"))] : []));
  const toggle = useCallback((id: string) => setOpen((was) => new Set(was.has(id) ? [...was].filter((one) => one !== id) : [...was, id])), []);
  const days = useMemo(() => groupByDay(entries, (entry) => entry.version.time).map(({ day, label, items }) => ({ id: day, label, rows: items.flatMap((entry) => (open.has(entry.id) ? [entry, ...savesOf(entry)] : [entry])) })), [entries, open]);
  const byId = useMemo(() => new Map(days.flatMap(({ rows }) => rows.map((entry) => [entry.id, entry] as const))), [days]);
  const rows = useMemo(() => days.map((day) => ({ id: day.id, items: day.rows.map((entry) => entry.id) })), [days]);
  const show = (id: string | null) => onShow(id === null ? null : (byId.get(id) ?? null));
  const keys = useListKeys({ rows, peek: shown !== null && byId.has(shown) ? shown : null, onOpen: show, onPeek: show, textOf: (id) => byId.get(id)?.label ?? didText(byId.get(id)!) });
  return (
    <>
      <RowList label={label} keys={keys} size="nav" className="history-list" still>
        {days.map((day, i) => (
          <RowGroup key={day.id} id={day.id} name={day.label}>
            <RowWindow ids={rows[i]!.items} height={ENTRY_HEIGHT}>
              {(id) => <EntryRow entry={byId.get(id)!} client={client} path={path} open={open.has(id)} onOpen={toggle} inner={id.includes("/")} />}
            </RowWindow>
          </RowGroup>
        ))}
      </RowList>
      {onOlder && (
        <Button tone="quiet" size="sm" className="history-older" disabled={busy} onClick={onOlder}>
          Show older
        </Button>
      )}
    </>
  );
}
