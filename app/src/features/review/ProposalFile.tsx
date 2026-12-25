// An agent's proposal in History: what it asks for and what became of it, in
// words and as the change itself, in place of the file it is kept in.

import { useMemo } from "react";

import { noteDiff } from "./change-words";
import { DiffView } from "./DiffView";

interface Kept {
  status: "pending" | "accepted" | "rejected";
  title: string;
  path: string;
  before: string | null;
  after: string | null;
  diff: string;
}

const PLACE = /^\.kasten\/proposals\/(?:archive\/)?[^/]+\.json$/;
const TOLD = {
  pending: "This change was put in Review.",
  accepted: "This change was accepted.",
  rejected: "This change was turned down.",
};

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/** The proposal in a file of history, or null when the file is something else or cannot be read. */
export function proposalIn(path: string, file: string | null): Kept | null {
  if (!file || !PLACE.test(path)) return null;
  try {
    const found = JSON.parse(file) as Record<string, unknown> | null;
    const status = found?.status;
    if (!found || (status !== "pending" && status !== "accepted" && status !== "rejected")) return null;
    const target = (found.target ?? {}) as Record<string, unknown>;
    return { status, title: text(target.title) ?? "", path: text(target.path) ?? "", before: text(found.before), after: text(found.after), diff: text(found.diff) ?? "" };
  } catch {
    return null;
  }
}

export function ProposalFile({ proposal, gone }: { proposal: Kept; gone: boolean }) {
  const { lines, details } = useMemo(() => noteDiff(proposal.path || "page.md", proposal.before, proposal.after), [proposal]);
  const changed = (proposal.before !== null || proposal.after !== null) && lines.some((line) => line.kind !== "same");
  return (
    <>
      <p className="px-3 py-2 text-13 text-muted">
        {gone ? "It no longer waits in Review." : TOLD[proposal.status]}
        {proposal.title && ` It is for “${proposal.title}”.`}
        {details.length > 0 && ` Also: ${details.join(", ")}.`}
      </p>
      {changed ? (
        <div className="max-h-80 overflow-auto border-t border-line">
          <DiffView lines={lines} mode="unified" context={2} limit={200} label={proposal.title ? `Proposed for ${proposal.title}` : "What was proposed"} />
        </div>
      ) : (
        proposal.diff && <p className="whitespace-pre-wrap border-t border-line px-3 py-2 text-13">{proposal.diff}</p>
      )}
    </>
  );
}
