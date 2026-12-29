// The health page (Settings → Privacy and safety): how the vault stands, in
// sections, with what to look at under each. Looking changes nothing: it reads
// the health report and the lists the window already holds. "Check now" reads
// every file (the core's check); a repair is shown first, and done only when
// asked, by an operation the app already has.

import "./health.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { useShell } from "../../lib/store";
import { Button } from "../../ui/Button";
import { Words } from "../../ui/Words";
import { useBackupStatus } from "../backup/use-backup-status";
import { useClashes } from "../clashes/store";
import { useBrowserOn } from "../browser/prefs";
import { browserBackend } from "../browser/backend";
import { useDiagramEditor } from "../diagrams/editor";
import { useDiagrams } from "../diagrams/store";
import type { SaveState } from "../workspace/page/page-session";
import { useStamp } from "../workspace/revision";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { sectionsOf, type Level, type Section } from "./health-sections";
import { useHealth } from "./health-store";
import { IssueRow } from "./IssueRow";

const DOT: Record<Level, string> = { ok: "bg-success", info: "bg-muted/60", warn: "bg-warning", fail: "bg-danger" };
const WORD: Record<Level, string> = { ok: "Fine", info: "For your information", warn: "Needs a look", fail: "Problem" };

/** The report is read again this long after the last change to the vault. */
const SETTLE_MS = 400;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function HealthCenter() {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const health = useHealth((s) => s.health);
  const report = useHealth((s) => s.report);
  // Only whether a save failed (and which) and whether one is under way
  // count: not each page's save going from edited to saving to saved.
  const failed = useShell((s) => Object.keys(s.saveStates).find((path) => s.saveStates[path] === "failed"));
  const writing = useShell((s) => Object.values(s.saveStates).some((state) => state === "edited" || state === "saving"));
  const saves = useMemo<Record<string, SaveState>>(() => ({ ...(writing ? { "": "saving" as const } : {}), ...(failed !== undefined ? { [failed]: "failed" as const } : {}) }), [failed, writing]);
  const commitError = useVaultStatus((s) => s.error);
  const diagrams = useDiagrams((s) => s.list);
  const editor = useDiagramEditor((s) => s.info);
  const browserOn = useBrowserOn();
  const [checking, setChecking] = useState(false);

  // Reading only: the report, the diagrams' list and whether the editor is installed.
  useEffect(() => {
    if (!client) return;
    void useHealth.getState().refresh();
    if (!useDiagrams.getState().loaded) void useDiagrams.getState().load();
    if (!useDiagramEditor.getState().info) void useDiagramEditor.getState().refresh();
  }, [client]);

  // While this page is open the whole report follows the vault: the status bar
  // reads only its own light look after a save, so the full report is read here.
  const stamp = useStamp("notes", "boards", "decks");
  const pending = useVaultStatus((s) => s.status?.pending);
  const opened = useRef(true);
  useEffect(() => {
    if (!client) return;
    // The reading above is the first one.
    if (opened.current) {
      opened.current = false;
      return;
    }
    const timer = setTimeout(() => void useHealth.getState().refresh(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [client, stamp, pending, commitError]);

  const remote = useVaultStatus((s) => s.status?.remote ?? null);
  const backup = useBackupStatus((s) => s.status);
  const clashList = useClashes((s) => s.list);
  const clashes = useMemo(() => (clashList ? new Set(clashList.map((item) => item.copy)) : null), [clashList]);
  const editorInstalled = editor ? editor.installed : null;
  const sections = useMemo(
    () => (health ? sectionsOf({ health, saves, commitError, report, diagrams, notes, remote, backup, clashes, editorInstalled, browser: { available: browserBackend().available, on: browserOn } }) : []),
    [health, saves, commitError, report, diagrams, notes, remote, backup, clashes, editorInstalled, browserOn],
  );

  if (!client) return null;
  const check = async () => {
    setChecking(true);
    try {
      await useHealth.getState().check();
    } catch (err) {
      useWorkspace.getState().toast(message(err), "failed");
    } finally {
      setChecking(false);
    }
  };
  const again = () => void useHealth.getState().refresh();

  return (
    <div className="kasten-health" aria-label="Vault health">
      <div className="kasten-health-bar">
        <p className="kasten-health-note">Looking here changes nothing. A fix is shown first and done only when you ask.</p>
        <Button size="sm" icon="refresh" onClick={again}>
          Refresh
        </Button>
        <Button size="sm" icon="check" disabled={checking} onClick={() => void check()}>
          <Words room="Checking…">{checking ? "Checking…" : "Check now"}</Words>
        </Button>
      </div>
      {health ? (
        sections.map((section) => <SectionView key={section.id} section={section} context={{ editorInstalled }} onRepaired={again} />)
      ) : (
        <p role="status" className="kasten-health-note">
          Reading the vault…
        </p>
      )}
    </div>
  );
}

function SectionView({ section, context, onRepaired }: { section: Section; context: { editorInstalled: boolean | null }; onRepaired(): void }) {
  return (
    <section className="kasten-health-section" aria-label={section.title} data-section={section.id} data-level={section.level}>
      <span aria-hidden="true" className={`kasten-health-dot ${DOT[section.level]}`} />
      <h4 className="kasten-health-title" tabIndex={-1}>
        {section.title}
        <span className="sr-only"> — {WORD[section.level]}</span>
      </h4>
      <p className="kasten-health-summary">{section.summary}</p>
      {section.issues.length > 0 && (
        <ul className="kasten-health-issues">
          {section.issues.map((issue) => (
            <IssueRow key={issue.id} issue={issue} level={section.level} context={context} onRepaired={onRepaired} />
          ))}
        </ul>
      )}
    </section>
  );
}
