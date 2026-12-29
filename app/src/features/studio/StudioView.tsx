import "../smart/smart.css";
import "./studio.css";

import { useCallback, useEffect, useRef, useState } from "react";

import { inTauri } from "../../lib/api";
import type { NoteMeta } from "../../lib/vault/types";
import { Button, IconButton } from "../../ui/Button";
import { ErrorLine } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { SmartFrame } from "../smart/SmartFrame";
import { onVaultChange } from "../smart/vault-changes";
import { studioAllowRun, studioBackend, studioFrameLoaded, studioInfo, studioRunAnyway, type StudioPageInfo } from "./studio-backend";
import { ViewSource } from "./ViewSource";

const HOME = "app/index.html";
/** How long the vault must be quiet before the Studio's code is looked at again. */
const QUIET_MS = 400;

const words = (err: unknown, fallback: string) => (err instanceof Error ? err.message : typeof err === "string" ? err : fallback);

/** What changed in the answer, as text, so an unchanged one does not draw again. */
const stamp = (info: StudioPageInfo) => JSON.stringify([info.hash, info.allowed, info.unfinished, info.ready, info.problems, info.title, info.apps]);

/**
 * A Studio, shown full view. Its page is code an agent wrote, so nothing runs until a person has
 * looked at it and pressed "Allow to run" for exactly this code; a change to the code asks again.
 * It runs in the smart pages' sandboxed frame, behind the manifest. A page that cannot start, or
 * that reports an error, says so here: this view is never a blank frame.
 */
export function StudioView({ project }: { project: NoteMeta }) {
  // Another Studio in the same view starts from nothing: what was read, allowed or chosen for the first is not the second's.
  return <StudioPage key={project.path} project={project} />;
}

function StudioPage({ project }: { project: NoteMeta }) {
  const [info, setInfo] = useState<StudioPageInfo | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [source, setSource] = useState(false);
  const [entry, setEntry] = useState(HOME);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useRef("");
  const desktop = inTauri();

  const load = useCallback(() => {
    if (!desktop) return Promise.resolve();
    return studioInfo(project.path).then(
      (found) => {
        setFailed(null);
        if (stamp(found) !== shown.current) {
          shown.current = stamp(found);
          setInfo(found);
        }
      },
      (err: unknown) => setFailed(words(err, "The app could not read this Studio.")),
    );
  }, [desktop, project.path]);

  useEffect(() => {
    void load();
  }, [load, reload]);

  // Code an agent changes while this is open is looked at again, so the person is asked before it runs.
  useEffect(() => {
    if (!desktop) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = onVaultChange(() => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => void load(), QUIET_MS);
    });
    return () => {
      if (timer !== null) clearTimeout(timer);
      stop();
    };
  }, [desktop, load]);

  const lastError = useCallback(() => {
    void studioBackend.errors(project.path).then(
      (log) => {
        const last = log.records[log.records.length - 1];
        setProblem(last ? last.message : null);
      },
      () => {},
    );
  }, [project.path]);

  const allow = () => {
    if (!info || busy) return;
    setBusy(true);
    setProblem(null);
    studioAllowRun(project.path, info.hash).then(
      () => {
        setBusy(false);
        setStopped(false);
        setReload((n) => n + 1);
      },
      (err: unknown) => {
        setBusy(false);
        setProblem(words(err, "That choice could not be kept."));
        void load();
      },
    );
  };

  const again = () => {
    setProblem(null);
    setStopped(false);
    setReload((n) => n + 1);
  };

  // A Studio that did not finish loading last time is not started again unasked: the person has looked at the code and says so.
  const runAnyway = () => {
    if (busy) return;
    setBusy(true);
    studioRunAnyway(project.path).then(
      () => {
        setBusy(false);
        again();
      },
      (err: unknown) => {
        setBusy(false);
        setProblem(words(err, "That choice could not be kept."));
      },
    );
  };

  const running = info !== null && info.ready && info.allowed && !info.unfinished && !stopped;
  const title = info?.title ?? project.title;

  const body = () => {
    if (!desktop) return <p className="kasten-smart-note">Studios open in the KastenFlow app.</p>;
    if (failed) {
      return (
        <ErrorLine className="kasten-smart-note kasten-studio-note" message={`“${project.title}” could not be opened as a Studio: ${failed}`} safe="Its files are unchanged." onRetry={again} />
      );
    }
    if (info === null) {
      return <Wait className="kasten-smart-wait" label="Loading this Studio" />;
    }
    if (!info.ready) {
      return (
        <div className="kasten-smart-note kasten-studio-note">
          <p>This Studio has no page yet. Its page is the files in the app folder of the project, which an agent writes.</p>
          <p>
            Try asking your agent: <code>Build the page of the Studio “{info.title}”. Call the studio tool with kind help first.</code>
          </p>
          {info.problems.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      );
    }
    if (!info.allowed) {
      return (
        <div className="kasten-studio-allow" role="group" aria-label="This Studio has not run yet">
          <p>
            <strong>This Studio’s code has not run yet.</strong> An agent may have written it. It runs in a sandbox with no network, and reads only the notes its manifest lists. Look at the code, then allow it.
          </p>
          <p className="kasten-studio-facts">
            {info.files.length} files, {Math.max(1, Math.round(info.totalBytes / 1024))} kB. Code {info.hash.slice(0, 12)}. If an agent changes the code later, you are asked again.
          </p>
          <p className="kasten-studio-actions">
            <Button tone="primary" size="sm" disabled={busy} onClick={allow}>
              Allow to run
            </Button>
            <Button size="sm" onClick={() => setSource((s) => !s)}>
              {source ? "Hide the code" : "View the code"}
            </Button>
          </p>
          {problem && (
            <p role="alert" className="kasten-studio-problem">
              {problem}
            </p>
          )}
        </div>
      );
    }
    if (info.unfinished) {
      return (
        <div className="kasten-studio-allow" role="group" aria-label="This Studio did not finish loading last time">
          <p>
            <strong>This Studio did not finish loading the last time it ran.</strong> Its code may be stuck in a loop, which freezes the whole window, so it has not been started again. Look at the code, or ask your agent to fix it, then run it.
          </p>
          <p className="kasten-studio-actions">
            <Button size="sm" onClick={() => setSource((s) => !s)}>
              {source ? "Hide the code" : "View the code"}
            </Button>
            <Button tone="primary" size="sm" disabled={busy} onClick={runAnyway}>
              Run anyway
            </Button>
          </p>
          {problem && (
            <p role="alert" className="kasten-studio-problem">
              {problem}
            </p>
          )}
        </div>
      );
    }
    if (stopped) {
      return (
        <p className="kasten-smart-note kasten-studio-note" role="status">
          Stopped. Nothing of this Studio is running. Press Run to start it again.
        </p>
      );
    }
    return (
      <>
        {problem && (
          <div className="kasten-studio-error" role="alert">
            <p>
              <strong>This Studio reported an error:</strong> {problem}
            </p>
            <p className="kasten-studio-actions">
              <Button size="sm" onClick={() => setSource(true)}>
                View source
              </Button>
              <Button size="sm" onClick={again}>
                Reload
              </Button>
            </p>
          </div>
        )}
        <div className="kasten-smart-stage">
          <SmartFrame pagePath={project.path} pageId={info.id} title={`${title} (Studio)`} entry={entry} fill backend={studioBackend} reloadKey={`${reload}:${info.hash}`} onErrors={lastError} onLoaded={(frame) => void studioFrameLoaded(frame).catch((error) => console.warn("Studio: could not note that its page finished loading:", error))} />
        </div>
      </>
    );
  };

  return (
    <div className="kasten-smart-page kasten-studio">
      <header className="kasten-smart-bar kasten-studio-bar" role="toolbar" aria-label="Studio">
        <h1 className="kasten-smart-title">{title}</h1>
        <span className="kasten-studio-kind">Studio</span>
        {info && info.apps.length > 0 && info.allowed && (
          <select
            className="ui-btn ui-dropdown"
            aria-label="Open an app of this Studio"
            value={entry}
            onChange={(event) => {
              setEntry(event.target.value);
              setProblem(null);
            }}
          >
            <option value={HOME}>Home</option>
            {info.apps.map((app) => (
              <option key={app.name} value={`${app.dir}/index.html`}>
                {app.name}
              </option>
            ))}
          </select>
        )}
        {desktop && <IconButton icon="refresh" label="Reload this Studio" size="sm" onClick={again} />}
        {desktop && info && info.files.length > 0 && <IconButton icon="code" label="View source" size="sm" active={source} onClick={() => setSource((s) => !s)} />}
        {running && (
          <Button size="sm" onClick={() => setStopped(true)}>
            Stop
          </Button>
        )}
        {info && info.ready && info.allowed && !info.unfinished && stopped && (
          <Button size="sm" tone="primary" onClick={again}>
            Run
          </Button>
        )}
      </header>
      {body()}
      {source && info && <ViewSource project={project.path} files={info.files} version={info.hash} />}
    </div>
  );
}
