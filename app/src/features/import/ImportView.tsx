// Bringing notes in from another app: pick where from (with how to get the
// notes out), browse for, type or paste the folder or export file, or drop it
// on the window; look at what would come across, then import it as one
// change, which the result can take back. Either can be stopped on the way,
// and goes on while another view is open (job.ts).

import { useEffect, useRef, useState, type FormEvent } from "react";

import { inTauri } from "../../lib/api";
import { scrollMotion } from "../../lib/motion";
import { Button } from "../../ui/Button";
import { ViewFrame } from "../../ui/ViewFrame";
import { FolderPicker } from "../vaults/FolderPicker";
import { PlanCard, ResultCard } from "./ImportCards";
import { ImportWork } from "./ImportWork";
import { again, edit, look, lookAt, start, undo, useImportJob } from "./job";
import { KindPicker } from "./KindPicker";
import { EXPORT_FILES, KINDS, pathTip } from "./kinds";

import "./import.css";

/** As one thing takes the place of another, the keys go on where the last one
 * was pressed: to the progress, then to the card that comes, which is also
 * brought into view. Where there is none, a press that lost its place is
 * given back the folder field. */
function useNextPlace(stage: string) {
  const view = useRef<HTMLDivElement>(null);
  const was = useRef(stage);
  useEffect(() => {
    if (was.current === stage) return;
    was.current = stage;
    const now = [...(view.current?.querySelectorAll<HTMLElement>("[data-import-now]") ?? [])].at(-1);
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (now) {
      if (lost || !now.contains(document.activeElement)) now.focus({ preventScroll: true });
      // Progress only comes clear of the window's edge, where its Cancel would lie under the assistant's button.
      now.scrollIntoView?.({ behavior: scrollMotion(), block: stage === "plan" || stage === "done" ? "start" : "nearest" });
    } else if (lost) view.current?.querySelector("input")?.focus();
  }, [stage]);
  return view;
}

const Stopped = () => (
  <p className="kasten-import-stopped" role="status">
    Stopped. Nothing was changed.
  </p>
);

export function ImportView() {
  const { from, source, project, busy, plan, done, error, stopped } = useImportJob();
  const [browsing, setBrowsing] = useState(false);
  const info = KINDS.find((k) => k.id === from)!;
  const view = useNextPlace(busy ?? (done ? "done" : plan ? "plan" : error ? "error" : stopped ? "stopped" : "start"));
  const check = (event: FormEvent) => {
    event.preventDefault();
    void look();
  };

  return (
    <ViewFrame title="Bring your notes in" width="page">
      <div ref={view} className="kasten-import">
        {!done && <p className="kasten-import-about">From another app or a folder on this computer. Everything arrives as one project, in one change you can undo.</p>}

        {done ? (
          <>
            <ResultCard done={done} undoing={busy === "undoing"} onUndo={() => void undo()} onAgain={again} />
            {busy && <ImportWork key={busy} busy={busy} />}
            {stopped && <Stopped />}
          </>
        ) : (
          <>
            <KindPicker picked={info} disabled={busy !== null} onPick={(id) => useImportJob.setState({ from: id })} />
            {/* What was looked at is what gets imported: no edits while looking or importing. */}
            <form className="kasten-import-form" onSubmit={check} aria-busy={busy !== null}>
              <label className="kasten-import-field">
                <span>Folder or file</span>
                <span className="kasten-import-pick">
                  <input className="ui-field" value={source} onChange={(e) => edit({ source: e.target.value })} placeholder={info.example} spellCheck={false} autoComplete="off" disabled={busy !== null} />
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
                <input className="ui-field" value={info.kind === "bundle" ? "" : project} onChange={(e) => edit({ project: e.target.value })} placeholder={info.kind === "bundle" ? "Its own name" : "Named after the folder"} disabled={busy !== null || info.kind === "bundle"} />
                <small>{info.kind === "bundle" ? "A KastenFlow project keeps its own name, so this is left empty." : "The project everything goes into. Journal days join your journal."}</small>
              </label>
              <Button type="submit" size="lg" tone={plan ? "secondary" : "primary"} disabled={!source.trim() || busy !== null}>
                See what would come in
              </Button>
            </form>

            {busy && <ImportWork key={busy} busy={busy} />}
            {stopped && <Stopped />}
            {plan && busy !== "importing" && <PlanCard plan={plan} busy={busy !== null} onImport={() => void start()} />}
            {browsing && (
              <FolderPicker
                title="Pick the folder or export file"
                start={source.trim() || undefined}
                pickLabel="Look at"
                files={EXPORT_FILES}
                either
                onPick={(path) => {
                  setBrowsing(false);
                  void lookAt(path);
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
      </div>
    </ViewFrame>
  );
}
