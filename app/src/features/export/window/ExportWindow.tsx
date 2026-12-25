// The export window: on the left the export as it will look, on the right the few choices. Pages come out as a PDF, a Word file, a web
// page or Markdown, saved in Downloads; a project also as a folder to bring into another vault. Closing it lets an export that is under
// way go on in a notice (run.ts).

import "./export.css";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { Button, IconButton } from "../../../ui/Button";
import { Disclosure } from "../../../ui/Disclosure";
import { Modal } from "../../../ui/Modal";
import { Segmented } from "../../../ui/Segmented";
import { EmptyState } from "../../../ui/States";
import { BundleChoices, BundleContents, useBundle } from "../../projects/export/bundle";
import { useExportRequest, type ExportRequest } from "../../projects/export/request";
import { titleOf } from "../../workspace/names";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { projects as projectsOf } from "../../workspace/tree";
import type { ExportChoices, Paper } from "../types";
import { FORMATS, choicesOf, hasPaper, hasTheme, pagesFrom, type Pages, type Scope } from "./choices";
import { PreviewPane } from "./PreviewPane";
import { goOnInNotice, howFar, missedWords, runExport, useExportRun } from "./run";
import { usePreview } from "./use-preview";

const NONE: Pages[] = [];

export default function ExportWindow() {
  const request = useExportRequest((s) => s.request);
  return request && <Window key={request.page ?? ""} request={request} />;
}

function Window({ request }: { request: ExportRequest }) {
  const close = useExportRequest((s) => s.close);
  const notes = useWorkspace((s) => s.notes);
  const client = useWorkspace((s) => s.client);
  const saved = usePrefs((s) => s.exportChoices);
  // A page's window is about that page; a project's lets another be chosen.
  const [project, setProject] = useState(request.project ?? "");
  const [as, setAs] = useState(request.as ?? null);
  const [wanted, setWanted] = useState<Scope>(request.page ? "page" : "project");
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const run = useExportRun((s) => s.run);
  const heading = useId();

  const projects = useMemo(() => projectsOf(notes).filter((n) => n.project).sort((a, b) => titleOf(a).localeCompare(titleOf(b))), [notes]);
  const path = request.page ?? projects.find((p) => p.project === project)?.path;
  const all = useMemo(() => (path ? pagesFrom(notes, path) : NONE), [notes, path]);
  const pages = all.find((p) => p.scope === wanted) ?? all[0] ?? null;
  const folder = request.page ? (notes.find((n) => n.path === path)?.project ?? null) : project || null;
  // A folder for another vault is the whole project, so it is offered where that is what is exported.
  const bundles = !request.page || pages?.scope === "project";
  const bundling = as === "bundle" && bundles;

  const choices = useMemo<ExportChoices>(() => ({ ...choicesOf(saved), ...(as && as !== "bundle" ? { format: as } : {}) }), [saved, as]);
  const choose = (patch: Partial<ExportChoices>) => {
    setError(null);
    usePrefs.getState().set({ exportChoices: { ...choicesOf(saved), ...patch } });
  };
  const pickFormat = (value: ExportChoices["format"] | "bundle") => {
    setAs(value);
    if (value !== "bundle") choose({ format: value });
  };

  const preview = usePreview(client, bundling ? null : pages, choices);
  const bundle = useBundle(bundling ? folder : null, projects.find((p) => p.project === folder)?.title ?? folder ?? "");

  // Closed while it runs, the export goes on in a notice. (A development build mounts twice: the dialog is then still there.)
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      queueMicrotask(() => !here.current && goOnInNotice());
    };
  }, []);

  const start = async (print = false) => {
    if (!client || !pages) return;
    setError(null);
    setMine(true);
    const wrong = await runExport({ client, pages, choices, set: preview.set, print });
    if (!here.current) return;
    setMine(false);
    if (wrong) setError(wrong);
    else if (!cancelled.current && !print) close();
    cancelled.current = false;
  };
  const cancelled = useRef(false);
  const cancel = () => {
    cancelled.current = true;
    run?.cancel();
  };

  const busy = mine || bundle.busy;
  const format = FORMATS.find((f) => f.value === choices.format)!;
  const title = request.page ? `Export “${pages?.title ?? ""}”` : "Export a project";

  return (
    <Modal labelledBy={heading} onClose={close} className="kasten-export">
      {bundling ? (
        <BundleContents bundle={bundle} />
      ) : pages ? (
        <PreviewPane preview={preview} choices={choices} count={pages.list.length} />
      ) : (
        <section className="kasten-export-preview">
          <EmptyState icon="folder" title={request.page ? "This page is not there any more" : "Choose a project to export"} />
        </section>
      )}
      <div className="kasten-export-side">
        <header>
          <h2 id={heading} title={title}>
            {title}
          </h2>
          <IconButton icon="close" label="Close" size="sm" onClick={close} />
        </header>
        <div className="kasten-export-choices">
          {!request.page && (
            <label className="block">
              <span className="kasten-export-legend">Project</span>
              <select className="ui-field" aria-label="Project" value={project} disabled={busy || bundle.done !== null} onChange={(event) => setProject(event.target.value)}>
                {!project && <option value="">Choose a project</option>}
                {projects.map((p) => (
                  <option key={p.project} value={p.project!}>
                    {titleOf(p)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {request.page && all.length > 1 && !bundling && (
            <Options legend="What" disabled={busy}>
              {all.map((p) => (
                <Option key={p.scope} name="scope" label={p.label} checked={p === pages} onPick={() => setWanted(p.scope)} />
              ))}
            </Options>
          )}
          <Options legend="As" disabled={busy}>
            {FORMATS.map((f) => (
              <Option key={f.value} name="format" label={f.label} about={f.about} checked={!bundling && choices.format === f.value} onPick={() => pickFormat(f.value)} />
            ))}
            {bundles && <Option name="format" label="Folder" about="To bring into another vault" checked={bundling} onPick={() => pickFormat("bundle")} />}
          </Options>
          {bundling ? (
            <BundleChoices bundle={bundle} />
          ) : (
            <Details choices={choices} choose={choose} disabled={busy} />
          )}
          {!bundling && preview.missed.length > 0 && (
            <Disclosure title={missedWords(preview.missed)} className="kasten-export-missed">
              <ul>
                {preview.missed.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
        <footer>
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          {mine && run ? (
            <Going now={run.now} onCancel={cancel} />
          ) : bundling ? (
            bundle.done ? null : (
              <div className="kasten-export-buttons">
                <Button tone="primary" disabled={busy || !bundle.plan || !bundle.dest.trim()} onClick={() => void bundle.write()}>
                  {bundle.busy ? "Exporting…" : "Export"}
                </Button>
              </div>
            )
          ) : (
            <div className="kasten-export-buttons">
              {run && <span className="kasten-export-other">Another export is still going on</span>}
              {choices.format === "pdf" && (
                <Button disabled={!client || !pages || run !== null} onClick={() => void start(true)}>
                  Print…
                </Button>
              )}
              <Button tone="primary" disabled={!client || !pages || run !== null} onClick={() => void start()}>
                {format.save}
              </Button>
            </div>
          )}
        </footer>
      </div>
    </Modal>
  );
}

function Options({ legend, disabled, children }: { legend: string; disabled: boolean; children: ReactNode }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="kasten-export-legend">{legend}</legend>
      {children}
    </fieldset>
  );
}

function Option({ name, label, about, checked, onPick }: { name: string; label: string; about?: string; checked: boolean; onPick: () => void }) {
  return (
    <label className="kasten-export-option">
      <input type="radio" name={`export-${name}`} aria-label={label} checked={checked} onChange={onPick} />
      <span>{label}</span>
      {about && <small>{about}</small>}
    </label>
  );
}

function Details({ choices, choose, disabled }: { choices: ExportChoices; choose: (patch: Partial<ExportChoices>) => void; disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="kasten-export-details">
      {hasTheme(choices.format) && (
        <div className="kasten-export-line">
          <span>Colours</span>
          <Segmented
            radio
            label="Colours"
            value={choices.theme}
            choices={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
            onChange={(theme) => choose({ theme })}
          />
        </div>
      )}
      {hasPaper(choices.format) && (
        <div className="kasten-export-line">
          <span>Page size</span>
          <Segmented<Paper>
            radio
            label="Page size"
            value={choices.paper}
            choices={[
              { value: "a4", label: "A4" },
              { value: "letter", label: "Letter" },
            ]}
            onChange={(paper) => choose({ paper })}
          />
        </div>
      )}
      <label className="kasten-export-tick">
        <input type="checkbox" checked={choices.facts} onChange={(event) => choose({ facts: event.target.checked })} />
        With properties
      </label>
      <label className="kasten-export-tick">
        <input type="checkbox" checked={choices.comments} onChange={(event) => choose({ comments: event.target.checked })} />
        With comments
      </label>
    </fieldset>
  );
}

function Going({ now, onCancel }: { now: Parameters<typeof howFar>[0]; onCancel: () => void }) {
  return (
    <div className="kasten-export-going">
      <div>
        <span role="status">{howFar(now)}…</span>
        <progress aria-label="Exporting" {...(now.total > 1 ? { value: now.done, max: now.total } : {})} />
      </div>
      <Button onClick={onCancel}>Cancel</Button>
    </div>
  );
}
