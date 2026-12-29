import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { kept, openVaultWindow } from "../workspace/vault-window";
import { capturedWords, newIn, phoneMarks } from "./from-phone";
import { Inbox } from "./Inbox";

const card = (id: string, title: string) => `---\nid: ${id}\ntitle: ${title}\ntype: card\ncreated: 2026-10-07T18:42:33+02:00\ncapture: web\n---\nSaid.\n`;
const web = (n: number) => `inbox/web/2026-10-07-184233-01K6Z3M0V7Q2N5W8R4T6Y9XBC${n}.md`;
const notes = (...ns: number[]) => Object.fromEntries(ns.map((n) => [web(n), card(`01K6Z3M0V7Q2N5W8R4T6Y9XBC${n}`, `Thought ${n}`)]));

async function show(files: Record<string, string>) {
  const vault = new MemoryVault({ "inbox/here.md": "---\ntitle: Written here\ntype: card\n---\nHere.\n", ...files });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
}

beforeEach(() => {
  localStorage.clear();
  openVaultWindow(`/vault-${Math.random()}`);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("says how many came from the phone since the last look, and marks each", async () => {
  await show(notes(1, 2));
  vi.useFakeTimers();
  const first = render(<Inbox />);
  expect(screen.getByText("2 captured on the go")).toBeTruthy();
  expect(screen.getAllByText("From your phone")).toHaveLength(2);
  act(() => vi.advanceTimersByTime(1500));
  // It stays while the Inbox is open.
  expect(screen.getByText("2 captured on the go")).toBeTruthy();
  first.unmount();

  render(<Inbox />).unmount();
  render(<Inbox />);
  expect(screen.queryByText(/on the go/)).toBeNull();
  vi.useRealTimers();
  await act(() => show(notes(1, 2, 3)));
  expect(screen.getByText("1 captured on the go")).toBeTruthy();
});

it("a glance is not a look, and what is kept is no longer than the Inbox", async () => {
  await show(notes(1, 2, 3));
  vi.useFakeTimers();
  render(<Inbox />).unmount();
  act(() => vi.advanceTimersByTime(1500));
  expect(kept()?.phoneSeen).toBeUndefined();
  render(<Inbox />);
  act(() => vi.advanceTimersByTime(1500));
  expect(kept()?.phoneSeen).toHaveLength(3);
  vi.useRealTimers();
  await act(() => show(notes(3)));
  await vi.waitFor(() => expect(kept()?.phoneSeen).toHaveLength(1), 3000);
});

it("counts thousands quickly", () => {
  const cards = Array.from({ length: 20_000 }, (_, i) => ({ path: `inbox/web/${i}.md`, id: `01K6Z3M0V7Q2N5W8${String(i).padStart(10, "0")}` }));
  const marks = phoneMarks(cards);
  expect(newIn(marks, new Set(marks.slice(5)))).toBe(5);
  expect(capturedWords(1)).toBe("1 captured on the go");
});
