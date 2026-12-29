import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { NoteMeta } from "../../../../../lib/vault/types";
import { useTags } from "../../../../tags/store";
import { useWorkspace } from "../../../../workspace/store";
import { setup } from "../../hub-test-kit";
import { NOW, projectNote, summary, TODAY } from "../../test-support";
import { itemOf, type ProjectItem } from "../item";
import type { HubActions } from "../way-props";
import { TimelineWay } from "./TimelineWay";

const parts = { steps: new Map(), recent: new Map() };
const actions = { open: vi.fn(), menu: vi.fn(), peek: vi.fn(), edit: vi.fn(), moved: vi.fn() } satisfies HubActions;
const keys = { status: "status", words: {}, due: "due" };

function Shown({ list, beside = null }: { list: readonly ProjectItem[]; beside?: string | null }) {
  return <TimelineWay items={list} groups={[{ id: "group:active", name: "Active", items: list }]} group="status" today={TODAY} now={NOW} keys={keys} beside={beside} actions={actions} />;
}

let client: ReturnType<typeof setup>["client"];
function show(props: Record<string, Record<string, unknown>>, beside: string | null = null) {
  const list = Object.keys(props).map((folder) => summary(folder));
  ({ client } = setup(list));
  const notes = list.map((s) => projectNote(s.folder, s.title, { props: props[s.folder], created: "2026-09-01" }));
  useWorkspace.setState({ notes: notes as NoteMeta[] });
  useTags.setState({ schemas: [] });
  render(<Shown beside={beside} list={list.map((s, i) => itemOf(s, notes[i]!, parts, TODAY, NOW))} />);
}
const bar = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}, `) });
const writes = () => client.updateProps!.mock.calls;

beforeEach(() => {
  vi.setSystemTime(NOW);
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("a bar says its days, and a project with no deadline offers one", () => {
  show({ thesis: { start: "2026-09-10", due: "2026-10-05" }, garden: {} });
  expect(bar("Thesis").getAttribute("aria-label")).toMatch(/^Thesis, from .*10.*, deadline .*5.*, passed$/);
  expect(bar("Garden").getAttribute("aria-label")).toMatch(/made .*, no deadline$/);
  fireEvent.click(screen.getByRole("button", { name: "Add a deadline to Garden" }));
  expect(actions.edit).toHaveBeenCalledWith("garden", "day");
});

test("a run of arrow keys is one write of both days, with one Undo", async () => {
  show({ thesis: { start: "2026-09-10", due: "2026-11-05" } });
  bar("Thesis").focus();
  fireEvent.keyDown(bar("Thesis"), { key: "ArrowRight" });
  fireEvent.keyDown(bar("Thesis"), { key: "ArrowRight", shiftKey: true });
  // It shows at once, before anything is written.
  expect(bar("Thesis").getAttribute("aria-label")).toMatch(/deadline .*13/);
  expect(writes()).toHaveLength(0);
  await waitFor(() => expect(writes()).toHaveLength(1), { timeout: 3000 });
  expect(writes()[0]).toEqual(["projects/thesis/_project.md", { start: "2026-09-18", due: "2026-11-13" }]);
  await waitFor(() => expect(useWorkspace.getState().toasts).toHaveLength(1));
  await act(async () => void (await useWorkspace.getState().toasts[0]!.action!.run()));
  await waitFor(() => expect(writes()[1]).toEqual(["projects/thesis/_project.md", { start: "2026-09-10", due: "2026-11-05" }]));
});

test("Alt moves only the deadline, in the property that holds it", async () => {
  show({ thesis: { start: "2026-09-10", end: "2026-11-05" } });
  fireEvent.keyDown(bar("Thesis"), { key: "ArrowLeft", altKey: true });
  await waitFor(() => expect(writes()).toHaveLength(1), { timeout: 3000 });
  expect(writes()[0]![1]).toEqual({ end: "2026-11-04" });
});

test("a drag of the end of an open bar gives the project its deadline", async () => {
  show({ garden: {} });
  const grip = bar("Garden").querySelector('[data-grip="end"]')!;
  fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 100 });
  fireEvent.pointerMove(window, { buttons: 1, pointerId: 1, clientX: 100 + 14 * 3 });
  expect(bar("Garden").textContent).toMatch(/Nov/);
  fireEvent.pointerUp(window, { pointerId: 1, clientX: 100 + 14 * 3 });
  await waitFor(() => expect(writes()).toHaveLength(1), { timeout: 3000 });
  expect(writes()[0]![1]).toEqual({ due: "2026-11-04" });
});

test("up and down walk the rows and the one beside follows; Space shows it and Enter opens it", () => {
  show({ thesis: {}, garden: {} }, "thesis");
  bar("Thesis").focus();
  fireEvent.keyDown(bar("Thesis"), { key: "ArrowDown" });
  expect(document.activeElement).toBe(bar("Garden"));
  expect(bar("Thesis").tabIndex).toBe(-1);
  expect(actions.peek).toHaveBeenCalledWith("garden");
  fireEvent.keyDown(bar("Garden"), { key: " " });
  expect(actions.peek).toHaveBeenLastCalledWith("garden");
  fireEvent.keyDown(bar("Garden"), { key: "Enter" });
  expect(actions.open).toHaveBeenCalledWith("garden", "here");
});

test("the scale is remembered for the vault", () => {
  show({ thesis: {} });
  fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
  expect(JSON.parse(localStorage.getItem("kasten.projects-timeline")!)).toEqual({ "test-vault": "quarter" });
});
