// M in the Inbox, and the letters typed right after it: none is lost while the
// "Move to" picker loads, and Enter files the note only from a list that is there.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { MovePicker, MovePickerSoon } from "../../shell/move-picker";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { Inbox } from "./Inbox";

/** The picker's code stays on its way until `arrive` is called, in the last test. */
const way = vi.hoisted(() => {
  let arrive = () => {};
  const there = new Promise<void>((resolve) => (arrive = resolve));
  return { there, arrive };
});
vi.mock("../workspace/overlays/MovePicker", async (original) => {
  await way.there;
  return original();
});

let vault: MemoryVault;

/** The Inbox and the picker as the window draws them. */
function Window({ triage }: { triage: boolean }) {
  const moving = useShell((s) => s.moving);
  return (
    <>
      <Inbox triage={triage} />
      {moving && (
        <Suspense fallback={<MovePickerSoon />}>
          <MovePicker path={moving} />
        </Suspense>
      )}
    </>
  );
}

const press = (key: string) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key }));
const field = async () => within(await screen.findByRole("dialog", { name: "Move to" })).getByRole<HTMLInputElement>("textbox");
const idea = async () => (await vault.list()).find((n) => n.title === "Idea");

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({
    "projects/pottery/_project.md": "---\ntitle: Pottery\ntype: project\n---\n",
    "inbox/idea.md": "---\ntitle: Idea\ntype: card\n---\nA glaze.\n",
  });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  useShell.setState({ moving: null });
});
afterEach(cleanup);

describe("letters typed right after M", () => {
  it("are not the list's keys: D after M trashes nothing", async () => {
    render(<Window triage={false} />);
    act(() => document.querySelector<HTMLElement>("[data-capture]")!.focus());
    await press("m");
    await press("d");
    expect(await idea()).toBeDefined();
  });

  it("are let go by Escape before the picker came", async () => {
    render(<Window triage />);
    for (const key of ["m", "z", "Escape"]) await press(key);
    expect(useShell.getState().moving).toBeNull();
  });

  it("wait for the picker, and Enter chooses only from its list", async () => {
    render(<Window triage />);
    for (const key of ["m", "p", "o", "x", "Backspace", "t", "Enter"]) await press(key);
    await act(async () => way.arrive());
    expect((await field()).value).toBe("pot");
    expect((await idea())?.path).toBe("inbox/idea.md");
    await act(async () => void fireEvent.keyDown(await field(), { key: "Enter" }));
    expect((await idea())?.project).toBe("pottery");
  });
});
