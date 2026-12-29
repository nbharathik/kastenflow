// What agents suggest for the pages: their proposals that change the text of a
// page (the review queue has those), and changes held back because the person
// was writing in the same words. This file is small, since every page asks it
// whether there is anything to show; what draws and decides loads only then.

import { useMemo } from "react";
import { create } from "zustand";

import type { Proposal } from "../../lib/vault/types";
import { isTextChange } from "../chat/review/stale";
import { useReview } from "../review/store";
import { nowAt } from "../workspace/drafts";
import { useWorkspace } from "../workspace/store";

interface Texts {
  /** The text of the page it was made against, and the text it asks for. */
  before: string;
  after: string;
}

export interface Suggestion extends Texts {
  id: string;
  /** Waits in the vault for a decision, or was held back in this window. */
  kind: "proposal" | "waiting";
  path: string;
  client: string;
  /** It takes the place of what the person writes there, where they say so. */
  over?: boolean;
  proposal?: Proposal;
}

interface SuggestionState {
  /** Changes held back, the oldest first. They are this window's: the file has what else came with them. */
  waiting: readonly Suggestion[];
  /** Proposals as the person has decided them, while that is on its way to the vault. */
  decided: Readonly<Record<string, Texts>>;
  /** Put aside for now, by id: they still wait in Review. */
  hidden: ReadonlySet<string>;
  /** A suggestion to go to as soon as its page has drawn it. */
  reveal: string | null;
}

export const useSuggestionStore = create<SuggestionState>()(() => ({ waiting: [], decided: {}, hidden: new Set(), reveal: null }));

let made = 0;

/** Keeps a change to words the person was writing for them to decide: `base` is the page as it now is without it, `theirs` the page
 * with it. A newer one from the same writer takes the place of the one before. */
export function addWaiting(path: string, { client, base, theirs }: { client: string; base: string; theirs: string }): void {
  if (base === theirs) return;
  const next: Suggestion = { id: `waiting-${++made}`, kind: "waiting", path, client, before: base, after: theirs, over: true };
  useSuggestionStore.setState((s) => ({ waiting: [...s.waiting.filter((one) => one.client !== client || nowAt(one.path) !== nowAt(path)), next] }));
}

/** Puts a held-back change as `next` in the place of the one with this id; null takes it away. */
export function setWaiting(id: string, next: Suggestion | null): void {
  useSuggestionStore.setState(({ waiting }) => {
    const others = waiting.filter((one) => one.id !== id);
    return { waiting: next ? [...others, next] : others };
  });
}

/** Lays what the person decided of a proposal over what the vault says of it; null takes that away. */
export function setDecided(id: string, texts: Texts | null): void {
  useSuggestionStore.setState(({ decided: { [id]: _was, ...others } }) => ({ decided: texts ? { ...others, [id]: texts } : others }));
}

export const hideSuggestions = (ids: readonly string[]) => useSuggestionStore.setState((s) => ({ hidden: new Set([...s.hidden, ...ids]) }));

/** Opens a suggestion's page with its first change in view. */
export function showSuggestion(id: string, path: string): void {
  useSuggestionStore.setState((s) => ({ hidden: new Set([...s.hidden].filter((one) => one !== id)), reveal: id }));
  useWorkspace.getState().openPath(path);
}

function ofProposal(p: Proposal, decided: Texts | undefined): Suggestion | null {
  if (!isTextChange(p)) return null;
  const { before, after } = decided ?? p;
  return { id: p.id, kind: "proposal", path: p.target.path, client: p.client, before, after, proposal: p };
}

/** A suggestion as it stands now, wherever it waits. */
export function latest(id: string): Suggestion | null {
  const { waiting, decided } = useSuggestionStore.getState();
  const proposal = useReview.getState().proposals.find((p) => p.id === id);
  return proposal ? ofProposal(proposal, decided[id]) : (waiting.find((one) => one.id === id) ?? null);
}

/** What is suggested for the page at `path` and not put aside, the oldest first. */
export function useSuggestionsFor(path: string): readonly Suggestion[] {
  const proposals = useReview((s) => s.proposals);
  const { waiting, decided, hidden } = useSuggestionStore();
  return useMemo(() => {
    const here = nowAt(path);
    const found = [...proposals.map((p) => ofProposal(p, decided[p.id])), ...waiting];
    return found.filter((one): one is Suggestion => one !== null && nowAt(one.path) === here && one.before !== one.after && !hidden.has(one.id));
  }, [proposals, waiting, decided, hidden, path]);
}

/** Whether the page at `path` has anything to show: false for nearly every page, which then loads nothing more. */
export const useHasSuggestions = (path: string): boolean => useSuggestionsFor(path).length > 0;
