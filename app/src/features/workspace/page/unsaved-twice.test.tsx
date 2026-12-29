// A page that cannot be saved, open in two panes or closed and opened again: what
// was typed in each is kept, goes on in the page, and is saved without a copy.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { whereWords } from "./not-saved";
import { unsavedNow } from "./open-page";
import { leftUnsaved, nextRun, unsavedFor, writeUnsavedNow } from "./unsaved";
import { useNoteSession } from "./use-note-session";

const PATH = "library/notes.md";
const PAGE = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\nOne\n\nTwo\n\nThree\n";

/** The preview vault, standing in for the desktop app's, which keeps typing. */
class DesktopVault extends MemoryVault {
  override readonly kind = "vault" as unknown as "preview";
}

let vault: DesktopVault;
const bodyNow = async () => (await vault.read(PATH)).text.split("---\n").at(-1);
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  localStorage.clear();
  nextRun();
  useWorkspace.setState({ toasts: [] });
  vault = new DesktopVault({ [PATH]: PAGE });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(() => {
  cleanup();
  writeUnsavedNow();
  vi.restoreAllMocks();
});

async function open() {
  const pane = renderHook(() => useNoteSession(vault, PATH));
  await waitFor(() => expect(pane.result.current.loaded).not.toBeNull());
  return { ...pane, session: () => pane.result.current.session.current! };
}
/** Every save is refused; answers how to have them work again. */
function refuse(): () => void {
  const spies = (["saveBody", "setMeta", "rename"] as const).map((name) => vi.spyOn(vault, name).mockRejectedValue(new Error("The disk is full")));
  return () => spies.forEach((spy) => spy.mockRestore());
}

it("typed in two panes and never saved: both are there after the app ended", async () => {
  const [a, b] = [await open(), await open()];
  refuse();
  a.session().editBody("One, and left\n\nTwo\n\nThree\n");
  b.session().editBody("One\n\nTwo\n\nThree, and right\n");
  await act(async () => void (await a.session().flush()));
  writeUnsavedNow();
  expect(unsavedFor(PATH)?.body).toBe("One, and left\n\nTwo\n\nThree, and right\n");
});

it("typed over the same words in two panes: each is kept, and neither is called left behind while the app runs", async () => {
  const [a, b] = [await open(), await open()];
  const well = refuse();
  a.session().editBody("Left\n\nTwo\n\nThree\n");
  b.session().editBody("Right\n\nTwo\n\nThree\n");
  writeUnsavedNow();
  expect(leftUnsaved()).toEqual([]);
  // As the next start finds them.
  const stored = () => Object.keys(localStorage).filter((at) => at.startsWith("kasten.unsaved:")).map((at) => (JSON.parse(localStorage.getItem(at)!) as { body: string }).body.split("\n")[0]).sort();
  expect(stored()).toEqual(["Left", "Right"]);
  well();
  await act(async () => void (await a.session().flush()));
  await act(async () => void (await b.session().flush()));
  writeUnsavedNow();
  expect(stored()).toEqual([]);
  const texts = await Promise.all((await vault.list()).map(async (n) => (await vault.read(n.path)).text));
  expect(texts.some((t) => t.includes("Left"))).toBe(true);
  expect(texts.some((t) => t.includes("Right"))).toBe(true);
});

it("closed while its save fails, and opened again: goes on with it, title too, and makes no copy", async () => {
  const first = await open();
  const well = refuse();
  first.session().editBody("One, typed\n\nTwo\n\nThree\n");
  first.session().rename("My notes");
  await act(async () => void (await first.session().flush()));
  first.unmount();
  await waitFor(() => expect(unsavedNow()).toEqual([{ path: PATH, title: "My notes", closed: true }]));
  expect(whereWords(unsavedNow())).toBe("What you typed is kept on this computer: open it again to go on");

  const again = await open();
  expect(again.result.current.loaded?.body).toBe("One, typed\n\nTwo\n\nThree\n");
  expect(again.session().typedTitle).toBe("My notes");
  expect(unsavedNow()).toEqual([{ path: PATH, title: "My notes" }]);
  expect(toasts().join("\n")).not.toContain("last closed");
  well();
  await act(async () => void (await again.session().flush()));
  expect(await vault.list()).toHaveLength(1);
  const saved = await vault.read((await vault.list())[0]!.path);
  expect(saved.meta.title).toBe("My notes");
  expect(saved.text).toContain("One, typed\n\nTwo\n\nThree\n");
  expect(unsavedNow()).toEqual([]);
});

it("closed while its save fails, changed by an agent and opened again: has both", async () => {
  const first = await open();
  const well = refuse();
  first.session().editBody("One, typed\n\nTwo\n\nThree\n");
  await act(async () => void (await first.session().flush()));
  first.unmount();
  await waitFor(() => expect(unsavedNow()).toHaveLength(1));
  well();
  const fresh = await vault.read(PATH);
  await vault.saveBody(PATH, "One\n\nTwo\n\nThree, by an agent\n", fresh.hash);
  const again = await open();
  expect(again.result.current.loaded?.body).toBe("One, typed\n\nTwo\n\nThree, by an agent\n");
  await act(async () => void (await again.session().flush()));
  expect(await bodyNow()).toBe("One, typed\n\nTwo\n\nThree, by an agent\n");
  expect(await vault.list()).toHaveLength(1);
});
