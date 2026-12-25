// What the window asks about a vault that needs putting right: which of two
// versions to keep, what changed while the app was closed, and whether the
// backup goes on in the vault's new folder.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { RescueOverlays } from "./RescueOverlays";
import { askAboutMove, tellAway, useRescue } from "./state";

const PAGE = "library/Plan.md";
const COPY = "library/Plan (conflict 2026-10-11 09-30).md";

let vault: MemoryVault;
const paths = async () => (await vault.list()).map((n) => n.path);
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(async () => {
  vault = new MemoryVault({ [PAGE]: "---\ntitle: Plan\n---\nMine.\n", [COPY]: "---\ntitle: Plan\n---\nTheirs.\n" });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
  render(<RescueOverlays />);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useRescue.setState({ asking: null });
  useWorkspace.setState({ client: null });
});

const compare = () => act(async () => useRescue.getState().ask({ kind: "copy", copy: { path: COPY, original: PAGE, by: "Dropbox" } }));

it("shows how two versions differ and puts the one not kept in the trash", async () => {
  await compare();
  expect(await screen.findByRole("table", { name: "How the copy differs from the original" })).toBeTruthy();
  expect(screen.getByText(/Dropbox left a second version/)).toBeTruthy();
  await press("Keep the original");
  await waitFor(() => expect(useRescue.getState().asking).toBeNull());
  expect(await paths()).toEqual([PAGE]);
  expect((await vault.read(PAGE)).text).toContain("Mine.");
  expect(await vault.listTrash()).toHaveLength(1);
});

it("puts the copy in the original's place", async () => {
  await compare();
  await screen.findByRole("table");
  await press("Keep the copy");
  await waitFor(() => expect(useRescue.getState().asking).toBeNull());
  expect(await paths()).toEqual([PAGE]);
  expect((await vault.read(PAGE)).text).toContain("Theirs.");
});

it("stays open and says why when nothing could be kept", async () => {
  vi.spyOn(vault, "keepCopy").mockRejectedValue(new Error("Another program holds the page"));
  await compare();
  await screen.findByRole("table");
  await press("Keep the copy");
  expect((await screen.findByRole("alert")).textContent).toContain("Another program holds the page");
  expect(useRescue.getState().asking).not.toBeNull();
});

it("tells once what changed while the app was closed, and takes it back from the comparison", async () => {
  vi.spyOn(vault, "commitChanges").mockResolvedValue([{ path: PAGE, before: "---\ntitle: Plan\n---\nOld.\n", after: "---\ntitle: Plan\n---\nMine.\n" }]);
  const undo = vi.spyOn(vault, "undoCommit").mockResolvedValue({ commit: "c2", conflict: null } as never);
  const away = { commit: "c1", files: 7 };
  tellAway({ away });
  tellAway({ away });
  const { toasts } = useWorkspace.getState();
  expect(toasts.map((t) => t.text)).toEqual(["7 files changed outside the app"]);
  expect(toasts[0]!.action?.label).toBe("Compare");
  await act(async () => void toasts[0]!.action!.run());
  expect(await screen.findByRole("dialog", { name: "7 files changed outside the app" })).toBeTruthy();
  expect(await screen.findByText(/Old\./)).toBeTruthy();
  await press("Undo these changes");
  await waitFor(() => expect(undo).toHaveBeenCalledWith("c1"));
  await waitFor(() => expect(useRescue.getState().asking).toBeNull());
});

it("asks whether the backup goes on after the folder was moved, and closing is no answer", async () => {
  const answer = vi.spyOn(vault, "answerVaultMoved").mockResolvedValue();
  vi.spyOn(vault, "vaultMoved").mockResolvedValue({ from: "/home/a/Notes", folder: "/home/a/Dropbox", remote: null } as never);
  await act(() => askAboutMove(vault));
  expect(await screen.findByText("/home/a/Dropbox")).toBeTruthy();
  await act(async () => void fireEvent.keyDown(document, { key: "Escape" }));
  expect(useRescue.getState().asking).toBeNull();
  expect(answer).not.toHaveBeenCalled();
  await act(() => askAboutMove(vault));
  await press("Go on as before");
  expect(answer).toHaveBeenCalledWith(true);
  await waitFor(() => expect(useRescue.getState().asking).toBeNull());
});
