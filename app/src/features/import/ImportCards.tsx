// What an import would bring, before it does, and what it brought, after:
// counts, where it goes, what reads differently, and what cannot come over.

import { useEffect, useRef } from "react";

import { formatCount } from "../../lib/format-count";
import { stampDay } from "../../lib/dates";
import type { ImportKind, ImportSummary, Imported } from "../../lib/vault/types";
import { Button } from "../../ui/Button";
import { Disclosure } from "../../ui/Disclosure";
import { Icon } from "../../ui/Icon";
import { useWorkspace } from "../workspace/store";
import { counts, tallies, total } from "./run";

const LABELS: Record<ImportKind, string> = {
  obsidian: "an Obsidian vault",
  markdown: "a folder of notes",
  notion: "a Notion export",
  logseq: "a Logseq graph",
  roam: "a Roam export",
  evernote: "an Evernote export",
  heptabase: "a Heptabase backup",
  bundle: "a KastenFlow project",
};

/** A card that comes takes the keys: what was pressed to bring it is gone or switched off. */
function useArrival() {
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
  }, []);
  return card;
}

const openPath = (path: string) => useWorkspace.getState().openPath(path);

function Tiles({ summary }: { summary: ImportSummary }) {
  return (
    <ul className="kasten-import-tiles" aria-label="How much">
      {tallies(summary).map(({ count, words }) => (
        <li key={words}>
          <strong>{formatCount(count)}</strong> <span>{words}</span>
        </li>
      ))}
    </ul>
  );
}

function Lines({ title, lines, open = false }: { title: string; lines: readonly string[]; open?: boolean }) {
  if (lines.length === 0) return null;
  return (
    <Disclosure title={title} meta={lines.length} defaultOpen={open}>
      <ul className="kasten-import-lines" aria-label={title}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Disclosure>
  );
}

function Details({ summary, before }: { summary: ImportSummary; before: boolean }) {
  return (
    <div className="kasten-import-details">
      {/* A clash with what the vault has, and a loss, are seen without asking, before anything is written. */}
      <Lines title="What this vault has already" lines={(summary.conflicts ?? []).map((c) => `${c.what}: ${c.resolution}`)} open={before} />
      <Lines title={before ? "What does not come over as it was" : "What did not come over as it was"} lines={summary.warnings} open={before} />
      <Lines title={before ? "What will be changed" : "What was changed"} lines={summary.changes ?? []} />
    </div>
  );
}

/** Where each part goes, in a sentence. */
function where(plan: ImportSummary): string {
  const folder = plan.projectPath.replace(/\/_project\.md$/, "");
  const parts = [`Pages go into ${folder}`];
  if (plan.daysAppended > 0) parts.push(`days into your journal (${formatCount(plan.daysAppended)} added to ${plan.daysAppended === 1 ? "a day" : "days"} you have)`);
  else if (plan.days > 0) parts.push("days into your journal");
  if (plan.files > 0) parts.push("files beside your vault's other files");
  return `${parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}` : parts[0]}.`;
}

function BeforeWords({ plan }: { plan: ImportSummary }) {
  const { day, same, updated } = plan.before!;
  const already = `${formatCount(same)} ${same === 1 ? "thing is" : "things are"} already here`;
  const newer = updated > 0 ? `, and ${formatCount(updated)} that changed there since ${updated === 1 ? "is" : "are"} brought up to date` : "";
  return (
    <p className="kasten-import-found">
      You brought this in on {stampDay(day)}, into <strong>“{plan.project}”</strong>. {already} and stay as they are{newer}.
      {total(plan) === 0 && " There is nothing new to bring in."}
    </p>
  );
}

export function PlanCard({ plan, busy, onImport }: { plan: ImportSummary; busy: boolean; onImport(): void }) {
  const card = useArrival();
  const nothing = total(plan) === 0;
  return (
    <section ref={card} tabIndex={-1} className="kasten-import-card" aria-label="What will come in">
      {plan.before ? (
        <BeforeWords plan={plan} />
      ) : (
        <p className="kasten-import-found">
          This is {LABELS[plan.kind]}. It becomes the project <strong>“{plan.project}”</strong>.
        </p>
      )}
      <Tiles summary={plan} />
      {!nothing && <p className="kasten-import-where">{where(plan)}</p>}
      <Details summary={plan} before />
      <div className="kasten-import-actions">
        {nothing ? (
          plan.before && (
            <Button size="lg" onClick={() => openPath(plan.projectPath)}>
              Open the project
            </Button>
          )
        ) : (
          <>
            <Button tone="primary" size="lg" disabled={busy} onClick={onImport}>
              Import {counts(plan)}
            </Button>
            <span>Nothing changes until you import, and the original is never touched.</span>
          </>
        )}
      </div>
    </section>
  );
}

interface ResultProps {
  done: Imported;
  undoing: boolean;
  onUndo(): void;
  onAgain(): void;
}

export function ResultCard({ done, undoing, onUndo, onAgain }: ResultProps) {
  const { summary, commit } = done;
  const card = useArrival();
  const report = summary.reportPath;
  return (
    <section ref={card} tabIndex={-1} className="kasten-import-card" aria-label="Imported">
      <p className="kasten-import-found">
        <Icon name="circle-check" className="mr-1 inline size-4 align-[-3px] text-success" /> Imported {counts(summary)} into <strong>“{summary.project}”</strong>.
      </p>
      <Tiles summary={summary} />
      <Details summary={summary} before={false} />
      <div className="kasten-import-actions">
        <Button tone="primary" size="lg" onClick={() => openPath(summary.projectPath)}>
          Open the project
        </Button>
        {report && (
          <Button size="lg" onClick={() => openPath(report)}>
            Read the import report
          </Button>
        )}
        {commit && (
          <Button size="lg" tone="quiet" disabled={undoing} onClick={onUndo}>
            {undoing ? "Undoing…" : "Undo the import"}
          </Button>
        )}
        <Button size="lg" tone="quiet" onClick={onAgain}>
          Import more
        </Button>
      </div>
    </section>
  );
}
