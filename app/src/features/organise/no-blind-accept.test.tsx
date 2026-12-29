// A plan changes many pages at once, so nothing accepts one unseen: not the
// card's button or its key, not "Accept all", and not the card in the chat.

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { Proposal } from "../../lib/vault/types";
import { ChatProposal } from "../chat/review/ChatProposal";
import { useDecisions, type Verb } from "../review/decide";
import { bySession } from "../review/group";
import { Review } from "../review/Review";
import { useReview } from "../review/store";
import { opWords } from "../review/words";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { planKinds } from "./proposal";
import { useOrganise } from "./request";

class AgentVault extends MemoryVault {
  pending: Proposal[] = [];
  accepted: string[] = [];
  rejected: string[] = [];
  override async proposals(): Promise<Proposal[]> {
    return [...this.pending];
  }
  override async acceptProposal(id?: string): Promise<unknown> {
    this.accepted.push(id!);
    this.pending = this.pending.filter((p) => p.id !== id);
    return {};
  }
  override async rejectProposal(id?: string): Promise<void> {
    this.rejected.push(id!);
    this.pending = this.pending.filter((p) => p.id !== id);
  }
}

const proposal = (id: string, op: Proposal["op"]): Proposal => ({
  id,
  created: `2026-10-29T09:00:0${id.length}Z`,
  session: "s1",
  client: "claude-code",
  status: "pending",
  op,
  target: null,
  reason: "Waits for you",
  note: null,
  diff: "",
  before: null,
  after: null,
  decided: null,
  decidedBy: null,
});

const PLAN = proposal("plan", {
  kind: "organise_project",
  plan: { project: "trip", note: "One page for each city", changes: [{ id: "c1", do: "rename", path: "a.md", title: "Oslo" }, { id: "c2", do: "merge", into: "a.md", from: ["b.md"] }, { id: "c3", do: "rename", path: "c.md", title: "Bergen" }], seen: {} },
});
const ONE = proposal("a", { kind: "capture", markdown: "One" });
const TWO = proposal("bb", { kind: "capture", markdown: "Two" });

let vault: AgentVault;
const looking = () => useOrganise.getState().request;

beforeEach(async () => {
  localStorage.clear();
  vault = new AgentVault({});
  vault.pending = [ONE, TWO, PLAN];
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
  useReview.setState({ proposals: vault.pending, loaded: true, error: null });
  useOrganise.setState({ request: null });
});
afterEach(cleanup);

it("says what a plan holds in a few words", () => {
  expect(opWords(PLAN.op)).toBe("A plan for the project “trip”: 3 changes");
  expect(planKinds(PLAN.op)).toEqual([{ label: "Merge", n: 1 }, { label: "Rename", n: 2 }]);
  // An agent's words are read with care.
  expect(opWords({ kind: "organise_project" })).toBe("A plan for the project “”: 0 changes");
  expect(planKinds({ kind: "organise_project", plan: { changes: [null, { do: "dance" }] } })).toEqual([{ label: "Other", n: 2 }]);
});

it("leaves plans out when everything of a session is accepted, and says they wait", async () => {
  const { result } = renderHook(() => useDecisions());
  await act(() => result.current.decideAll(bySession(vault.pending)[0]!, "accept"));
  expect(vault.accepted.sort()).toEqual(["a", "bb"]);
  expect(useReview.getState().proposals.map((p) => p.id)).toEqual(["plan"]);
  expect(useWorkspace.getState().toasts.at(-1)!.text).toBe("Accepted 2 proposals from claude-code. 1 plan still waits for you to look at");
  // One plan alone is not accepted by it either.
  await act(() => result.current.decideAll(bySession([PLAN])[0]!, "accept"));
  expect(vault.accepted).not.toContain("plan");
});

it("opens the plan from its card in Review, by the button and by the key, and can still reject it", async () => {
  render(<Review />);
  const card = document.querySelector<HTMLElement>('[data-proposal="plan"]')!;
  fireEvent.click(screen.getByRole("button", { name: /Look at the plan/ }));
  expect(looking()).toEqual({ project: "trip", proposal: "plan", mode: "ask" });
  useOrganise.setState({ request: null });
  await act(async () => void fireEvent.keyDown(card, { key: "a" }));
  expect(looking()?.proposal).toBe("plan");
  expect(vault.accepted).toEqual([]);
  await act(async () => void fireEvent.keyDown(card, { key: "r" }));
  expect(vault.rejected).toEqual(["plan"]);
});

it("opens the plan from its card in the chat", async () => {
  const { result } = renderHook(() => useDecisions());
  render(<ChatProposal proposal={PLAN} state={{}} onDecide={(p: Proposal, verb: Verb) => void result.current.decide(p, verb)} onRedo={() => {}} />);
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Look at the plan" })));
  expect(looking()?.proposal).toBe("plan");
  expect(vault.accepted).toEqual([]);
});
