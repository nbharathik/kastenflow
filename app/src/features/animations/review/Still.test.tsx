// The picture of an animation that waits for a decision: an image, whose program and scripts are never put in the page.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Proposal } from "../../../lib/vault/types";
import { ProposalCard } from "../../review/ProposalCard";
import Still from "./Still";

afterEach(cleanup);

describe("the picture of a proposed animation", () => {
  it("is an image of the size the settings give, and nothing of it is in the page", () => {
    render(<Still inside={'<script>alert(1)</script><circle r="9"/>'} settings={{ width: 400, height: 300 }} title="Search" />);
    const src = decodeURIComponent(screen.getByRole("img", { name: "The picture of Search" }).getAttribute("src")!);
    expect(src).toContain('viewBox="0 0 400 300"');
    expect(document.querySelector("svg, script, circle")).toBeNull();
  });

  it("stands above the code in a review card", async () => {
    const proposal = {
      id: "p1",
      client: "claude-code",
      session: "s",
      created: "2026-10-22T10:00:00Z",
      reason: "Waits",
      op: { kind: "make_animation", settings: { title: "Search" }, code: "play(create(circle()));", still: '<circle r="9"/>', asset: "assets/search.animation.svg" },
      target: { path: "assets/search.animation.svg", title: "Search" },
      before: null,
      after: "play(create(circle()));",
      diff: "Make the animation “Search”\n\n--- a\n+++ b\n",
    } as unknown as Proposal;
    render(<ProposalCard proposal={proposal} state={{}} mode="unified" note={undefined} onDecide={() => {}} onOpen={() => {}} onStep={() => {}} />);
    expect(await screen.findByRole("img", { name: "The picture of Search" })).toBeTruthy();
    expect(screen.getByText(/play\(create/)).toBeTruthy();
    expect(screen.getAllByText("Make the animation “Search”").length).toBeGreaterThan(0);
  });
});
