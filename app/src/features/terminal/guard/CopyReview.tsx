// Safe mode's end: what the agent changed in its copy of the vault. It comes
// in as one change or not at all; for a file that both sides changed, the
// person says which one stays.

import "../../review/review.css";

import { useCallback, useEffect, useMemo, useState } from "react";

import { said } from "../../../lib/said";
import { Button, IconButton } from "../../../ui/Button";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { EmptyState, ErrorState } from "../../../ui/States";
import { useListKeys } from "../../../ui/useListKeys";
import { Wait } from "../../../ui/Wait";
import { FileChange } from "../../review/FileChange";
import { count } from "../../review/words";
import { flushOpenPage } from "../../workspace/page/open-page";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { undoCommitted } from "../../workspace/undo";
import { terminalBackend } from "../backend";
import type { CopyChange, CopyPick } from "../types";
import { PanelFrame, type PanelProps } from "./PanelFrame";
import { readAgain } from "./report";
import { comesIn, WHAT } from "./words";

type Picks = Record<string, CopyPick>;

const GROUPS: { id: string; name: string; holds(change: CopyChange): boolean }[] = [
  { id: "both", name: "Changed by you too", holds: (c) => c.conflict && !c.refused },
  { id: "changes", name: "Changes", holds: (c) => !c.conflict && !c.refused },
  { id: "refused", name: "Never brought in", holds: (c) => c.refused },
];

const NONE: CopyChange[] = [];

export function CopyReview({ session, label, running, takeFocus, onClose }: PanelProps) {
  const [changes, setChanges] = useState<CopyChange[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const read = useCallback(async () => {
    try {
      setChanges((await terminalBackend().copyReport(session)).changes);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [session]);
  // Read again as the agent ends: what it did last belongs to it.
  useEffect(() => void read(), [read, running]);

  const all = changes ?? NONE;
  const open = all.filter((c) => c.conflict && !c.refused && !picks[c.path]).length;
  const coming = all.filter((c) => comesIn(c, picks)).length;

  const bringIn = async () => {
    setBusy(true);
    try {
      // Words still being written are the person's side of it.
      await flushOpenPage();
      const commit = await terminalBackend().copyApply(session, picks);
      await reloadLists();
      readAgain(session);
      useWorkspace.getState().toast(commit ? `Brought in ${count(coming, "change")}` : "Nothing had to change", undoCommitted(commit, { said: "Your vault is as it was before" }));
      onClose();
    } catch (err) {
      said("Could not bring the changes in")(err);
      void read();
    }
    setBusy(false);
  };
  const letGo = async () => {
    setBusy(true);
    try {
      await terminalBackend().copyDiscard(session);
      readAgain(session);
      useWorkspace.getState().toast("The changes in the copy are gone");
      onClose();
    } catch (err) {
      said("Could not let the changes go")(err);
    }
    setBusy(false);
    setAsking(false);
  };

  const why = running ? `You can bring them in when ${label} has ended.` : open > 0 ? `Choose for ${count(open, "page")} first.` : null;
  return (
    <PanelFrame
      title="Changes in the copy"
      takeFocus={takeFocus}
      onClose={onClose}
      actions={running && <IconButton icon="refresh" size="sm" label="Look again" onClick={() => void read()} />}
      foot={
        all.length > 0 && (
          <>
            {why && <p role="status">{why}</p>}
            <Button disabled={busy || running} onClick={() => setAsking(true)}>
              Let them go
            </Button>
            <Button tone="primary" disabled={busy || running || open > 0 || coming === 0} onClick={() => void bringIn()}>
              Bring in {count(coming, "change")}
            </Button>
          </>
        )
      }
    >
      {changes === null && error === null && <Wait className="py-10 text-center" label="Comparing the copy" />}
      {error !== null && <ErrorState title="Could not compare the copy" message={error} onRetry={() => void read()} />}
      {error === null && changes?.length === 0 && <EmptyState icon="check" title={running ? "No changes in the copy yet" : "Nothing was changed in the copy"} />}
      {error === null && all.length > 0 && <List changes={all} picks={picks} onPick={(path, pick) => setPicks((was) => ({ ...was, [path]: pick }))} />}
      {asking && (
        <ConfirmDialog title={`Let ${count(all.length, "change")} go?`} confirm="Let them go" danger busy={busy} onConfirm={() => void letGo()} onClose={() => setAsking(false)}>
          <p>The copy {label} worked in is deleted. Your vault stays as it is. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </PanelFrame>
  );
}

function List({ changes, picks, onPick }: { changes: CopyChange[]; picks: Picks; onPick(path: string, pick: CopyPick): void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, changes: changes.filter(g.holds) })).filter((g) => g.changes.length > 0), [changes]);
  const rows = useMemo(() => groups.map((g) => ({ id: g.id, items: g.changes.map((c) => c.path) })), [groups]);
  const show = (path: string, on: (was: boolean) => boolean) =>
    setOpen((was) => {
      const next = new Set(was);
      if (on(was.has(path))) next.add(path);
      else next.delete(path);
      return next;
    });
  const keys = useListKeys({
    rows,
    main: true,
    onOpen: (path) => show(path, (was) => !was),
    onSide: (path, right) => {
      show(path, () => right);
      return null;
    },
    textOf: (path) => changes.find((c) => c.path === path)?.title ?? "",
  });
  return (
    <RowList label="Changes in the copy" keys={keys}>
      {groups.map((group) => (
        <RowGroup key={group.id} id={group.id} name={group.name}>
          {group.changes.map((change) => [
            <Row
              key={change.path}
              id={change.path}
              title={change.title}
              mark={<Icon name={WHAT[change.what].icon} className="size-[15px]" />}
              aria-expanded={open.has(change.path)}
              detail={change.refused ? "Settings of KastenFlow or of the agent" : undefined}
              facts={WHAT[change.what].word}
            />,
            group.id === "both" && (
              <div key={`${change.path} pick`} role="row" className="kg-pick">
                <div role="gridcell">
                  <Choice change={change} pick={picks[change.path]} onPick={onPick} />
                </div>
              </div>
            ),
            open.has(change.path) && (
              <div key={`${change.path} diff`} role="row" className="kg-open">
                <div role="gridcell" className="p-2">
                  <FileChange file={change} note={undefined} withSource={false} />
                </div>
              </div>
            ),
          ])}
        </RowGroup>
      ))}
    </RowList>
  );
}

const SIDES: readonly { pick: CopyPick; label: string }[] = [
  { pick: "agent", label: "Use the agent's" },
  { pick: "mine", label: "Keep mine" },
];

/** Which side stays; neither is chosen until the person does. */
function Choice({ change, pick, onPick }: { change: CopyChange; pick: CopyPick | undefined; onPick(path: string, pick: CopyPick): void }) {
  return (
    <div role="group" aria-label={`Which “${change.title}” stays`} className="ui-seg">
      {SIDES.map((side) => (
        <button key={side.pick} type="button" aria-pressed={pick === side.pick} onClick={() => onPick(change.path, side.pick)}>
          {side.label}
        </button>
      ))}
    </div>
  );
}
