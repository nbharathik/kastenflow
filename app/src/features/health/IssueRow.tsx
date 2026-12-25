// One thing to look at on the health page: what it is, where it opens, and, if
// there is a repair, a preview of what it would do before it does anything.

import { useRef, useState } from "react";

import { FoldBox } from "../../lib/FoldBox";
import { Button } from "../../ui/Button";
import { giveFocus } from "../../ui/place";
import { Words } from "../../ui/Words";
import { openClash } from "../clashes/open";
import { useRescue } from "../rescue/state";
import { useWorkspace } from "../workspace/store";
import { openFromSettings, openSettingsAt } from "../workspace/views/settings/jump";
import type { Goto, Issue, Level } from "./health-sections";
import { planRepair, type RepairContext } from "./repairs";

/** Opens what an issue points at: a file, the Review or Automations view, or a place in Settings. */
export function open(to: Goto): void {
  if ("path" in to) openFromSettings(to.path);
  else if ("view" in to) useWorkspace.getState().go({ view: to.view });
  else openSettingsAt({ group: to.settings, ...(to.row ? { row: to.row } : {}) });
}

const wordsOf = (to: Goto): string => ("path" in to ? "Open" : "view" in to ? (to.view === "review" ? "Open Review" : "Open Automations") : "Open settings");

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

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
  const row = useRef<HTMLLIElement>(null);
  const plan = issue.repair ? planRepair(issue.repair, context) : null;

  const apply = async () => {
    if (!plan) return;
    // The button pressed goes, and often the row before the fix is through: the keyboard goes on from the heading above.
    const heading = row.current?.closest("section")?.querySelector<HTMLElement>(".kasten-health-title");
    setBusy(true);
    setProblem(null);
    try {
      setDone(await plan.apply(typed));
      giveFocus(heading);
      setPreviewing(false);
      onRepaired();
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    giveFocus(row.current?.querySelector<HTMLElement>("[aria-expanded]"));
    setPreviewing(false);
  };

  return (
    <FoldBox as="li" outer={row} open={previewing} className="kasten-health-issue" data-issue={issue.id} data-level={level}>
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
              <Button size="sm" tone="quiet" onClick={cancel}>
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
            <Button size="sm" tone="quiet" icon="open" aria-label={`${wordsOf(issue.go)}: ${issue.text}`} onClick={() => open(issue.go!)}>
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
