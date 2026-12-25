// The browser preview's changes that wait for review. Agents that connect
// over MCP need a vault on disk, so none come here by themselves: a test, or
// the console of a development build, puts them there
// (`kastenPropose(path, { after })`). They are decided as the core
// decides them (crates/kasten-core/src/engine/review_hunks.rs).

import type { Proposal, ProposalPart } from "../../../lib/vault/types";
import { merge3 } from "./merge";
import type { Stored } from "./stored";

const TEXT_OPS = new Set(["append", "replace_section", "edit", "edit_page"]);

export function pendingOf(data: Stored, id: string | undefined): Proposal {
  const found = data.proposals?.find((p) => p.id === id);
  if (!found) throw new Error("The browser preview has no agent proposals");
  return found;
}

/** The page a text change is about, and the text before and after it. */
export function textOf(p: Proposal): { path: string; before: string; after: string } {
  if (!TEXT_OPS.has(p.op.kind) || !p.target || p.before === null || p.after === null) throw new Error("Only a change to the text of a page can be kept in part");
  return { path: p.target.path, before: p.before, after: p.after };
}

/** `text`, written against `base`, with what the page changed since. */
export function mergedInto(base: string, text: string, now: string): string {
  const joined = merge3(base, text, now);
  if (joined === null) throw new Error("The note changed on the same lines since this was proposed");
  return joined;
}

/** What still waits once `part` is decided, on a page that now says `stands`; null when nothing does. */
export function waitsOn(p: Proposal, part: ProposalPart, stands: string): Proposal | null {
  const rest = part.rest === null ? null : mergedInto(part.body ?? part.base, part.rest, stands);
  if (rest === null || rest === stands) return null;
  const { path } = textOf(p);
  return { ...p, op: { kind: "edit", path, body: rest, base: stands, reason: p.note }, before: stands, after: rest, ...(part.body === null ? {} : { kept: true }) };
}

/** A proposed change to the text of a page, as an agent would leave it. */
export function proposalFor(id: string, now: number, page: { path: string; title: string }, before: string, wants: { after: string; client?: string; session?: string; note?: string }): Proposal {
  return {
    id,
    created: new Date(now).toISOString(),
    session: wants.session ?? `session-${wants.client ?? "claude-code"}`,
    client: wants.client ?? "claude-code",
    status: "pending",
    op: { kind: "edit", path: page.path, body: wants.after, base: before },
    target: { path: page.path, title: page.title },
    reason: "A full rewrite always waits for review",
    note: wants.note ?? null,
    diff: "",
    before,
    after: wants.after,
    decided: null,
    decidedBy: null,
  };
}
