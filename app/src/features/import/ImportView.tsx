// Bringing notes in from another app: pick where from (with how to get the
// notes out), browse for, type or paste the folder or export file, or drop it
// on the window; look at what would come across, then import it as one
// change, which the result can take back. Either can be stopped on the way.

import { useEffect, useRef, useState, type FormEvent } from "react";

import { inTauri } from "../../lib/api";
import type { ImportSummary, Imported } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { ViewFrame } from "../../ui/ViewFrame";
import { FolderPicker } from "../vaults/FolderPicker";
import { useImportRequest } from "./drop";
import { PlanCard, ResultCard } from "./ImportCards";
import { ImportWork } from "./ImportWork";
import { KindPicker } from "./KindPicker";
import { EXPORT_FILES, KINDS, pathTip } from "./kinds";
import { cancelImport, planImport, runImport, undoImport, useUndoneImport } from "./run";

import "./import.css";

type Busy = "looking" | "importing" | "undoing" | null;

export function ImportView() {
  const [from, setFrom] = useState(KINDS[0]!.id);
  const [source, setSource] = useState("");
  const [project, setProject] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [plan, setPlan] = useState<ImportSummary | null>(null);
  const [done, setDone] = useState<Imported | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopped, setStopped] = useState(false);
  // Whether Cancel was pressed: read when the work ends, which may be before the next render.
  const cancelled = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const requested = useImportRequest((s) => s.source);
  const undoneCommit = useUndoneImport((s) => s.commit);
  const info = KINDS.find((k) => k.id === from)!;
  // Taken back from the notice's Undo: the result card has nothing left to say.
  useEffect(() => {
    if (done?.commit && done.commit === undoneCommit) setDone(null);
  }, [done, undoneCommit]);
  // Cancel is gone when it has worked: the keys go back to where the look began.
  useEffect(() => {
    if (stopped) field.current?.focus();
  }, [stopped]);
  const options = { project: project.trim() || undefined };

  const begin = (what: Busy) => {
    cancelled.current = false;
    setStopping(false);
    setStopped(false);
    setError(null);
    setBusy(what);
  };
  const failed = (why: string) => (cancelled.current ? setStopped(true) : setError(why));
  const cancel = () => {
    cancelled.current = true;
    setStopping(true);
    void cancelImport();
  };

  const look = async (path: string) => {
    if (!path.trim() || busy) return;
    begin("looking");
    setPlan(null);
    const found = await planImport(path, options);
    setBusy(null);
    if (!found.ok) return failed(found.error);
    setPlan(found.value);
    // The steps shown are those of what it turned out to be.
    if (info.kind !== found.value.kind) setFrom(KINDS.findLast((k) => k.kind === found.value.kind)!.id);
  };
  const check = (event: FormEvent) => {
    event.preventDefault();
    void look(source);
  };
  // What is picked with Browse, or dropped on the window, is looked at at once.
  const lookAt = (path: string) => {
    setDone(null);
    setSource(path);
    void look(path);
  };
  useEffect(() => {
    if (!requested) return;
    useImportRequest.setState({ source: null });
    lookAt(requested);
  }, [requested]);
  const run = async () => {
    begin("importing");
    const imported = await runImport(source, options);
    setBusy(null);
    if (!imported.ok) return failed(imported.error);
    setDone(imported.value);
    setPlan(null);
  };
  const undo = async () => {
    if (!done?.commit) return;
    begin("undoing");
    const undone = await undoImport(done.commit);
    setBusy(null);
    if (undone.ok) setDone(null);
    else setError(undone.error);
  };
  const again = () => {
    setDone(null);
    setSource("");
    setProject("");
    setError(null);
  };
  // What was looked at is what gets imported.
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPlan(null);
    setStopped(false);
  };

  return (
    <ViewFrame width="page" className="kasten-import">
      <header className="kasten-import-head">
        <h1>Bring your notes in</h1>
        <p>From another app or a folder on this computer. Everything arrives as one project, in one change you can undo.</p>
      </header>

      {done ? (
        <ResultCard done={done} undoing={busy === "undoing"} onUndo={() => void undo()} onAgain={again} />
      ) : (
        <>
          <KindPicker picked={info} disabled={busy !== null} onPick={setFrom} />
          {/* What was looked at is what gets imported: no edits while looking or importing. */}
          <form className="kasten-import-form" onSubmit={check} aria-busy={busy !== null}>
            <label className="kasten-import-field">
              <span>Folder or file</span>
              <span className="kasten-import-pick">
                <input ref={field} className="ui-field" value={source} onChange={(e) => edit(setSource)(e.target.value)} placeholder={info.example} spellCheck={false} autoComplete="off" disabled={busy !== null} />
                {inTauri() && (
                  <Button size="lg" disabled={busy !== null} onClick={() => setBrowsing(true)}>
                    Browse…
                  </Button>
                )}
              </span>
              <small>{inTauri() ? `${pathTip()} Or drop it on the window.` : pathTip()}</small>
            </label>
            <label className="kasten-import-field">
              <span>Project</span>
              <input className="ui-field" value={project} onChange={(e) => edit(setProject)(e.target.value)} placeholder="Named after the folder" disabled={busy !== null} />
              <small>The project everything goes into. Journal days join your journal.</small>
            </label>
            <Button type="submit" size="lg" tone={plan ? "secondary" : "primary"} disabled={!source.trim() || busy !== null}>
              See what would come in
            </Button>
          </form>

          {busy && <ImportWork key={busy} label={busy === "looking" ? "Looking at your notes" : "Importing your notes"} stopping={stopping} onCancel={cancel} />}
          {stopped && (
            <p className="kasten-import-stopped" role="status">
              Stopped. Nothing was changed.
            </p>
          )}
          {plan && busy !== "importing" && <PlanCard plan={plan} busy={busy !== null} onImport={() => void run()} />}
          {browsing && (
            <FolderPicker
              title="Pick the folder or export file"
              start={source.trim() || undefined}
              pickLabel="Look at"
              files={EXPORT_FILES}
              either
              onPick={(path) => {
                setBrowsing(false);
                lookAt(path);
              }}
              onClose={() => setBrowsing(false)}
            />
          )}
        </>
      )}
      {error && (
        <p className="kasten-import-error" role="alert">
          {error}
        </p>
      )}
    </ViewFrame>
  );
}
