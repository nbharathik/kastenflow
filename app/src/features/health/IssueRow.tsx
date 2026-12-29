// One thing to look at on the health page: what it is, where it opens, and, if
// there is a repair, a preview of what it would do before it does anything.

import { useLayoutEffect, useRef, useState } from "react";

import { FoldBox } from "../../lib/FoldBox";
import { Button } from "../../ui/Button";
import { giveFocus } from "../../ui/place";
import { Words } from "../../ui/Words";
import { openClash } from "../clashes/open";
import { useRescue } from "../rescue/state";
import { useWorkspace } from "../workspace/store";
import { openFromSettings, openSettingsAt } from "../workspace/views/settings/jump";
import type { Goto, Issue, Level } from "./health-sections";
import { useHealth } from "./health-store";
import { planRepair, type RepairContext } from "./repairs";

/** Opens what an issue points at: a file, the Review or Automations view, or a place in Settings. */
export function open(to: Goto): void {
  if ("path" in to) openFromSettings(to.path);
  else if ("view" in to) useWorkspace.getState().go({ view: to.view });
  else openSettingsAt({ group: to.settings, ...(to.row ? { row: to.row } : {}) });
}

const wordsOf = (to: Goto): string => ("path" in to ? "Open" : "view" in to ? (to.view === "review" ? "Open Review" : "Open Automations") : "Open settings");

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The button of a row that shows its fix, or its last one. */
const fixButton = (row: Element | null | undefined) => row?.querySelector<HTMLElement>("[aria-expanded]") ?? [...(row?.querySelectorAll<HTMLElement>("button") ?? [])].pop();

interface Props {
  issue: Issue;
  /** How the section stands; colours the dot. */
  level?: Level;
  context: RepairContext;
  /** Called after a repair was done, so the report can be read again. */
  onRepaired(): void;
}

export function IssueRow({ issue, level = "info", context, onRepaired }: Props) {
  const [previewing, setPreviewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  /** What the fix did, for one that leaves the row standing for a while. */
  const [done, setDone] = useState<string | null>(null);
  const plan = issue.repair ? planRepair(issue.repair, context) : null;

  const row = useRef<HTMLLIElement>(null);
  // A row that goes with the focus in it (its fix is done) hands it to the one beside it, or the keyboard would start at the top again.
  useLayoutEffect(() => {
    const li = row.current;
    return () => {
      if (!li?.contains(document.activeElement)) return;
      const next = fixButton(li.nextElementSibling ?? li.previousElementSibling) ?? li.closest(".kasten-health")?.querySelector<HTMLElement>(".kasten-health-bar button:last-of-type");
      if (next) next.focus({ preventScroll: true });
      else giveFocus(li.closest("section")?.querySelector<HTMLElement>(".kasten-health-title"));
    };
  }, []);
  /** Folds the preview up, with the focus back on the button that opened it. */
  const fold = () => {
    fixButton(row.current)?.focus({ preventScroll: true });
    setPreviewing(false);
  };

  const apply = async () => {
    if (!plan || !issue.repair) return;
    // The button pressed goes quiet while the fix runs, and the row can go before it is through.
    fixButton(row.current)?.focus({ preventScroll: true });
    setBusy(true);
    setProblem(null);
    try {
      setDone(await plan.apply(typed));
      fold();
      useHealth.getState().repaired(issue.repair);
      onRepaired();
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FoldBox as="li" boxRef={row} open={previewing} className="kasten-health-issue" data-issue={issue.id} data-level={level}>
      <span aria-hidden="true" className="kasten-health-issue-dot" />
      <div className="kasten-health-issue-text">
        <span className="kasten-health-issue-title">{issue.text}</span>
        {issue.detail && <span className="kasten-health-issue-detail">{issue.detail}</span>}
        {done && !previewing && (
          <span role="status" className="kasten-health-issue-detail">
            {done}
          </span>
        )}
        {plan && previewing && (
          <div data-fold-body="" className="kasten-health-preview" role="group" aria-label="What the fix would do">
            <ul>
              {plan.will.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>{plan.leaves}</p>
            <p className="kasten-health-issue-detail">{plan.undo}</p>
            {plan.ask && <input type="text" className="ui-field font-mono" spellCheck={false} aria-label={plan.ask.label} placeholder={plan.ask.placeholder} value={typed} onChange={(event) => setTyped(event.target.value)} />}
            {plan.blocked && (
              <p role="status" className="kasten-health-blocked">
                {plan.blocked}
              </p>
            )}
            {problem && (
              <p role="alert" className="kasten-health-blocked">
                {problem}
              </p>
            )}
            <div className="kasten-health-preview-actions">
              <Button size="sm" tone="primary" disabled={busy || plan.blocked !== null || (plan.ask !== undefined && typed.trim() === "")} onClick={() => void apply()}>
                <Words room="Working…">{busy ? "Working…" : "Do it"}</Words>
              </Button>
              <Button size="sm" tone="quiet" onClick={fold}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
      {(issue.go || issue.compare || plan) && (
        <div className="kasten-health-issue-actions">
          {issue.choose && (
            <Button size="sm" aria-label={`Choose between the versions: ${issue.text}`} onClick={() => openClash(issue.choose)}>
              Choose
            </Button>
          )}
          {issue.go && (
            <Button size="sm" tone="quiet" icon="expand" aria-label={`${wordsOf(issue.go)}: ${issue.text}`} onClick={() => open(issue.go!)}>
              {wordsOf(issue.go)}
            </Button>
          )}
          {issue.compare && (
            <Button size="sm" aria-label={`Compare and keep one: ${issue.text}`} onClick={() => useRescue.getState().ask({ kind: "copy", copy: issue.compare! })}>
              Compare
            </Button>
          )}
          {plan && (
            <Button size="sm" tone={issue.choose ? "quiet" : "secondary"} aria-expanded={previewing} aria-label={`Preview the fix: ${issue.text}`} onClick={() => setPreviewing(!previewing)}>
              {previewing ? "Hide" : "Preview fix"}
            </Button>
          )}
        </div>
      )}
    </FoldBox>
  );
}
