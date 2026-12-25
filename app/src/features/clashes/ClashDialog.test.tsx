import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const vault = vi.hoisted(() => ({ handlers: {} as Record<string, (args: Record<string, unknown>) => unknown>, calls: [] as [string, Record<string, unknown>][] }));
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  invoke: async (cmd: string, args: Record<string, unknown>) => {
    vault.calls.push([cmd, args]);
    const handler = vault.handlers[cmd];
    if (!handler) throw `no answer for ${cmd}`;
    return handler(args);
  },
}));

import type { ClashItem, ClashView } from "../../lib/vault/sync-types";
import { useWorkspace } from "../workspace/store";
import ClashDialog from "./ClashDialog";
import { ClashLine, WithClashLine } from "./ClashLine";
import { openClash, useClashView } from "./open";
import { setClashes, useClashes } from "./store";

const plan: ClashItem = { copy: "library/Plan (from other computer 2026-09-28 10-20).md", path: "library/Plan.md", title: "Plan", kind: "text" };
const board: ClashItem = { copy: "boards/Map (from other computer 2026-09-28 10-20).canvas", path: "boards/Map.canvas", title: "Map", kind: "file" };
const planView: ClashView = {
  ...plan,
  mineHash: "m1",
  theirsHash: "t1",
  parts: [
    { kind: "field", name: "status", mine: "open", theirs: "done", both: false },
    { kind: "same", text: Array.from({ length: 14 }, (_, i) => `Line ${i}\n`).join("") },
    { kind: "lines", mine: "We meet on Monday\n", theirs: "We meet on Friday\n" },
  ],
};
const boardView: ClashView = { ...board, mineHash: "m2", theirsHash: "t2", parts: [] };

let list: ClashItem[];

beforeEach(() => {
  list = [plan, board];
  vault.calls.length = 0;
  vault.handlers = {
    clashes: () => list,
    clash: ({ copy }) => (copy === plan.copy ? planView : boardView),
    settle_clash: ({ copy }) => {
      const item = list.find((one) => one.copy === copy)!;
      list = list.filter((one) => one !== item);
      return { path: item.path, commit: "c1" };
    },
  };
  useClashes.setState({ list: null, byPath: new Map(), chosen: {} });
  useWorkspace.setState({ client: null, toasts: [] });
});
afterEach(cleanup);

const open = (copy?: string) => {
  openClash(copy);
  return render(<ClashDialog />);
};
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more });
const settled = () => vault.calls.filter(([cmd]) => cmd === "settle_clash").map(([, args]) => args);

it("is settled from the keyboard, goes on to the next one and offers Undo", async () => {
  open();
  const status = await screen.findByRole("group", { name: "status, not chosen yet" });
  await waitFor(() => expect(document.activeElement).toBe(status));
  expect(screen.getByRole("button", { name: "2 left to choose" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "12 lines the same" })).toBeTruthy();
  // This property cannot hold both values.
  press("3");
  expect(screen.getByRole("button", { name: "2 left to choose" })).toBeTruthy();
  press("t");
  press("ArrowDown");
  expect(document.activeElement?.getAttribute("data-place")).toBe("1");
  press("3");
  press("Enter", { ctrlKey: true });
  await waitFor(() => expect(settled()).toEqual([{ copy: plan.copy, mineHash: "m1", theirsHash: "t1", choices: ["theirs", "both"] }]));

  const map = await screen.findByRole("group", { name: "Which file to keep, not chosen yet" });
  expect(useWorkspace.getState().toasts.map((t) => [t.text, t.action?.label])).toEqual([["Settled “Plan”", "Undo"]]);
  fireEvent.click(within(map).getByRole("radio", { name: "Keep both" }));
  fireEvent.click(screen.getByRole("button", { name: /^Use this/ }));
  await waitFor(() => expect(useClashView.getState().open).toBe(false));
  expect(settled()[1]).toMatchObject({ copy: board.copy, choices: ["both"] });
});

it("reads the page again when it changed meanwhile, and keeps the choices that still fit", async () => {
  open(plan.copy);
  fireEvent.click(within(await screen.findByRole("radiogroup", { name: "Keep everywhere" })).getByRole("radio", { name: "Keep mine" }));
  vault.handlers.settle_clash = () => {
    vault.handlers.clash = () => ({ ...planView, mineHash: "m9", parts: [planView.parts[0]!, { kind: "lines", mine: "We meet on Tuesday\n", theirs: "We meet on Friday\n" }] });
    throw { kind: "changed", message: "The page changed" };
  };
  await act(async () => press("Enter", { metaKey: true }));
  expect(await screen.findByText(/changed in the meantime/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "1 left to choose" })).toBeTruthy();
  expect(screen.getByRole("group", { name: "status" })).toBeTruthy();
});

it("says why it could not be written when nothing changed, and keeps the choices when closed", async () => {
  const { unmount } = open(plan.copy);
  fireEvent.click(within(await screen.findByRole("radiogroup", { name: "Keep everywhere" })).getByRole("radio", { name: "Keep theirs" }));
  vault.handlers.settle_clash = () => {
    throw "The disk is full";
  };
  await act(async () => press("Enter", { ctrlKey: true }));
  expect((await screen.findByRole("alert")).textContent).toBe("The disk is full");
  press("Escape");
  expect(useClashView.getState().open).toBe(false);
  unmount();
  open(plan.copy);
  expect(await screen.findByRole("button", { name: /^Use this/ })).toHaveProperty("disabled", false);
});

it("says so when there is none, when it was settled elsewhere, and when it cannot be read", async () => {
  list = [];
  open().unmount();
  open();
  expect(await screen.findByText("No page was changed on two computers")).toBeTruthy();
  cleanup();
  vault.handlers.clash = () => {
    throw "There is no such file";
  };
  open(plan.copy);
  expect(await screen.findByText("This page has one version now")).toBeTruthy();
  cleanup();
  list = [plan];
  open(plan.copy);
  expect((await screen.findByRole("alert")).textContent).toContain("There is no such file");
  vault.handlers.clash = () => planView;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("group", { name: "status, not chosen yet" })).toBeTruthy();
});

it("a page says that it has a second version, on either of the two", () => {
  setClashes([plan]);
  render(<ClashLine path={plan.copy} />);
  render(<ClashLine path="library/Other.md" />);
  render(<ClashLine path={plan.path} />);
  expect(screen.getAllByText("Changed on two computers")).toHaveLength(2);
  useClashView.setState({ open: false, copy: null });
  fireEvent.click(screen.getAllByRole("button", { name: "Choose" })[0]!);
  expect(useClashView.getState()).toEqual({ open: true, copy: plan.copy });
});

it("shows the line above a board too, and keeps what is under it as the line comes and goes", () => {
  render(
    <WithClashLine path={board.path}>
      <input aria-label="Inside" />
    </WithClashLine>,
  );
  const inside = screen.getByLabelText("Inside");
  expect(screen.queryByRole("note")).toBeNull();
  act(() => setClashes([board]));
  expect(screen.getByRole("note", { name: "Changed on two computers" })).toBeTruthy();
  expect(screen.getByLabelText("Inside")).toBe(inside);
  act(() => setClashes([]));
  expect(screen.queryByRole("note")).toBeNull();
  expect(screen.getByLabelText("Inside")).toBe(inside);
});
