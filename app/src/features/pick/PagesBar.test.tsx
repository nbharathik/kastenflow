// The bar for picked pages, and for the one row a key was pressed on.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import type { PropDef } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { loadPagesBar, PagesBar } from "./PagesBar";
import { usePageActions, type PageActions } from "./use-page-actions";

const STATUS = { key: "Status", type: "select", options: ["Todo", "Done"] } as unknown as PropDef;
let vault: MemoryVault;
let asked: PageActions;

beforeAll(loadPagesBar);
beforeEach(async () => {
  vault = new MemoryVault({ "library/a.md": "---\nid: A\ntitle: Alpha\n---\nA\n", "library/b.md": "---\nid: B\ntitle: Beta\n---\nB\n" });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

function View({ picked = [], properties = [], takeOut }: { picked?: string[]; properties?: PropDef[]; takeOut?(paths: string[]): void }) {
  asked = usePageActions({ properties });
  const notes = useWorkspace((s) => s.notes);
  return <PagesBar rows={notes.filter((n) => picked.includes(n.path))} properties={properties} asked={asked} takeOut={takeOut} />;
}
const bar = () => screen.queryByRole("toolbar", { name: "Picked pages" });

it("stands for the current row while a key asks something of it, and goes when that closes", () => {
  render(<View properties={[STATUS]} />);
  expect(bar()).toBeNull();
  act(() => asked.actions.status!(["library/a.md"]));
  expect(bar()!.textContent).toContain("“Alpha”");
  fireEvent.keyDown(within(screen.getByRole("dialog", { name: "Set Status" })).getByRole("textbox"), { key: "Escape" });
  expect(bar()).toBeNull();
});

it("trashes the current row at once with Del, with an Undo", async () => {
  render(<View />);
  act(() => asked.actions.trash!(["library/a.md"]));
  await waitFor(async () => expect((await vault.list()).map((n) => n.path)).toEqual(["library/b.md"]));
  expect(useWorkspace.getState().toasts.at(-1)).toMatchObject({ text: "Moved “Alpha” to the trash", action: { label: "Undo" } });
});

it("offers a status, a date and taking out only where there is one", () => {
  const takeOut = vi.fn();
  const { rerender } = render(<View picked={["library/a.md"]} />);
  expect([asked.actions.status, asked.actions.date]).toEqual([undefined, undefined]);
  expect(within(bar()!).queryByRole("button", { name: /^Status/ })).toBeNull();
  expect(within(bar()!).queryByRole("button", { name: "Take out of this view" })).toBeNull();
  rerender(<View picked={["library/a.md"]} properties={[STATUS]} takeOut={takeOut} />);
  expect(within(bar()!).getByRole("button", { name: /^Status/ })).toBeTruthy();
  fireEvent.click(within(bar()!).getByRole("button", { name: "Take out of this view" }));
  expect(takeOut).toHaveBeenCalledWith(["library/a.md"]);
});
