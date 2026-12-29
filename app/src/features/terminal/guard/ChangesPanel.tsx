// What a session changed, newest first: what it did past the tools first,
// because nothing checked that, then what went through KastenFlow, then what
// the app put back by itself.

import "../../review/review.css";

import { useMemo, useState, type KeyboardEvent } from "react";

import { typingIn } from "../../../lib/keys";
import { Button, IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { EmptyState, ErrorState } from "../../../ui/States";
import { useListKeys } from "../../../ui/useListKeys";
import { Wait } from "../../../ui/Wait";
import { CommitFiles } from "../../review/CommitRow";
import { clock } from "../../review/group";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import type { GuardChange } from "../types";
import { keep, restore, undoAll } from "./acts";
import { Conflicts } from "./Conflicts";
import { PanelFrame, type PanelProps } from "./PanelFrame";
import { looksOpen, readAgain, setPanel, usePanel, useReport } from "./report";
import { changeIcon, changeTitle, changeWhat } from "./words";

const GROUPS: { id: string; name: string; holds(change: GuardChange): boolean }[] = [
  { id: "look", name: "To look at", holds: looksOpen },
  { id: "tool", name: "Through KastenFlow", holds: (c) => c.kind === "tool" },
  { id: "back", name: "Put back", holds: (c) => c.kind === "putBack" },
  { id: "seen", name: "Looked at", holds: (c) => c.kind === "outside" && !looksOpen(c) },
];

const NONE: GuardChange[] = [];

export function ChangesPanel({ session, label, running, takeFocus, onClose, alone = false }: PanelProps) {
  const { report, error } = useReport(session);
  const { conflicts, busy } = usePanel(session);
  const changes = report?.changes ?? NONE;
  return (
    <PanelFrame
      title="Changes"
      takeFocus={takeFocus}
      onClose={onClose}
      actions={
        alone && (report?.count ?? 0) > 0 ? (
          <Button size="sm" tone="quiet" disabled={busy} onClick={() => void undoAll(session, label, running)}>
            Undo all
          </Button>
        ) : undefined
      }
    >
      {report && report.session.historyMended > 0 && <p className="kg-line">It rewrote the history. KastenFlow put it back.</p>}
      {report && report.waiting > 0 && (
        <p className="kg-line">
          <button type="button" className="kg-link" onClick={() => useWorkspace.getState().go({ view: "review" })}>
            {report.waiting === 1 ? "1 waits" : `${report.waiting} wait`} in Review
          </button>
        </p>
      )}
      {conflicts.length > 0 && <Conflicts conflicts={conflicts} onClose={() => setPanel(session, { conflicts: [] })} />}
      {report === null && error !== null ? (
        <ErrorState title="Could not read the changes" message={error} onRetry={() => readAgain(session)} />
      ) : report === null ? (
        <Wait className="py-10 text-center" label="Reading the changes" />
      ) : changes.length === 0 ? (
        <EmptyState icon="history" title="No changes yet" />
      ) : (
        <List session={session} changes={changes} />
      )}
    </PanelFrame>
  );
}

function List({ session, changes }: { session: string; changes: GuardChange[] }) {
  const singleKeys = usePrefs((s) => s.singleKeys);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, changes: changes.filter(g.holds) })).filter((g) => g.changes.length > 0), [changes]);
  const rows = useMemo(() => groups.map((g) => ({ id: g.id, items: g.changes.map((c) => c.commit) })), [groups]);
  const show = (id: string, on: (was: boolean) => boolean) =>
    setOpen((was) => {
      const next = new Set(was);
      if (on(was.has(id))) next.add(id);
      else next.delete(id);
      return next;
    });
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (id) => show(id, (was) => !was),
    onSide: (id, right) => {
      show(id, () => right);
      return null;
    },
    textOf: (id) => {
      const change = changes.find((c) => c.commit === id);
      return change ? changeTitle(change) : "";
    },
  });

  /** Answers for a change, and goes on to the next one that waits. */
  const answer = (change: GuardChange, how: typeof keep) => {
    const waiting = changes.filter(looksOpen);
    const at = waiting.indexOf(change);
    const next = waiting[at + 1] ?? waiting[at - 1];
    void how(session, change);
    keys.goTo((next ?? change).commit);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!singleKeys || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || typingIn(event.target as Element)) return;
    const how = event.key === "r" ? restore : event.key === "a" ? keep : null;
    const change = how && changes.find((c) => c.commit === keys.state.current);
    if (!how || !change || !looksOpen(change)) return;
    event.preventDefault();
    answer(change, how);
  };

  return (
    <RowList label="Changes" keys={keys} onKeyDown={onKeyDown}>
      {groups.map((group) => (
        <RowGroup key={group.id} id={group.id} name={group.name}>
          {group.changes.map((change) => {
            const id = change.commit;
            const shown = open.has(id);
            const what = change.undone ? (change.kind === "outside" ? "Restored" : "Undone") : change.kept ? "Kept" : changeWhat(change);
            return [
              <Row
                key={id}
                id={id}
                title={changeTitle(change)}
                mark={<Icon name={changeIcon(change)} className="size-[15px]" />}
                done={change.undone}
                aria-expanded={shown}
                detail={change.shared ? "Either agent may have made this" : undefined}
                facts={[what, clock(change.time)]}
                actions={
                  looksOpen(change) && (
                    <>
                      <IconButton icon="restore" size="sm" label="Restore" title="Restore as it was before (R)" aria-keyshortcuts="R" onClick={() => answer(change, restore)} />
                      <IconButton icon="check" size="sm" label="Keep" title="Keep this change (A)" aria-keyshortcuts="A" onClick={() => answer(change, keep)} />
                    </>
                  )
                }
              />,
              shown && (
                <div key={`${id} files`} role="row" className="kg-open">
                  <div role="gridcell">
                    <CommitFiles id={id} className="space-y-2 p-2" />
                  </div>
                </div>
              ),
            ];
          })}
        </RowGroup>
      ))}
    </RowList>
  );
}
