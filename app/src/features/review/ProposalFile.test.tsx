import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { FileChange } from "./FileChange";

afterEach(cleanup);

const kept = { id: "p1", status: "pending", target: { path: "library/plan.md", title: "Plan" }, before: "---\nid: a\n---\nOne\n", after: "---\nid: a\n---\nOne\nTwo\n", diff: "" };
const show = (after: string | null, before: string | null = null, path = ".kasten/proposals/p1.json") => render(<FileChange file={{ path, before, after }} note={undefined} withSource={false} />);

it("shows a proposal as the change it asks for, not as its file", () => {
  show(JSON.stringify(kept, null, 2));
  expect(screen.getByText("This change was put in Review. It is for “Plan”.")).toBeTruthy();
  expect(screen.getByRole("table", { name: "Proposed for Plan" }).textContent).toContain("Two");
  expect(document.body.textContent).not.toContain('"status"');
});

it("says what became of one, and shows words where there is no text", () => {
  show(JSON.stringify({ ...kept, status: "rejected", before: null, after: null, diff: "Move Plan to Travel" }), null, ".kasten/proposals/archive/p1.json");
  expect(screen.getByText(/was turned down/)).toBeTruthy();
  expect(screen.getByText("Move Plan to Travel")).toBeTruthy();
});

it("shows a file it cannot read as it is", () => {
  show("{ broken");
  expect(screen.getByRole("table").textContent).toContain("{ broken");
});
