// Switching vaults or installing an update a moment after typing keeps
// the typing: it is written and committed before the app restarts.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useChat } from "../../chat/store";
import { CLAUDE, resetChat, scriptedChat } from "../../chat/test-kit";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { setValue } from "../../tags/actions";
import { writeEverything, writeEverythingOrStop, writeWaiting } from "./before-exit";
import { NotePage } from "./NotePage";
import { registerWriter } from "./open-page";

const SEED = {
  "library/welcome.md": "---\nid: W\ntitle: Welcome\n---\nGetting around\n",
};

let vault: MemoryVault;

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

describe("writing everything before the app restarts", () => {
  it("keeps typing from 300 ms before, inside the save delay, and commits it", async () => {
    await useWorkspace.getState().connect({ client: vault });
    useWorkspace.getState().openPath("library/welcome.md");
    render(<NotePage client={vault} path="library/welcome.md" />);
    const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
    await expect.poll(() => editor.textContent, { timeout: 20_000 }).toContain("Getting around");
    const commit = vi.spyOn(vault, "commitEdits");

    const line = editor.querySelector(".ProseMirror p")!.firstChild as Text;
    await act(async () => {
      line.data = "Getting around town";
      await new Promise((done) => setTimeout(done, 300));
    });
    // Nothing is written yet: the page waits for typing to pause.
    expect((await vault.read("library/welcome.md")).text).not.toContain("town");

    await act(() => writeEverything());
    expect((await vault.read("library/welcome.md")).text).toContain("Getting around town\n");
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("keeps the chats too, down to the last words of an answer still coming in", async () => {
    const chat = scriptedChat([CLAUDE]);
    resetChat(chat);
    await useChat.getState().loadProviders();
    const id = useChat.getState().start();
    await useChat.getState().send(id, "Tidy the deck");
    // Streamed text waits for the next frame, and a hidden window draws none.
    chat.emit({ chat: id, turn: "turn-1", kind: "text", text: "Half an answer", seq: 1 });
    await writeEverything();
    expect(chat.uis.at(-1)).toMatchObject({ chat: id, ui: { seq: 1, messages: [{ text: "Tidy the deck" }, { parts: [{ kind: "text", text: "Half an answer" }] }] } });
    resetChat(scriptedChat([CLAUDE]));
  });

  it("goes ahead with no vault open", async () => {
    await useWorkspace.getState().connect({ client: null });
    await expect(writeEverything()).resolves.toEqual([]);
    await expect(writeEverythingOrStop()).resolves.toBeUndefined();
  });

  it("waits for a value whose field was left just now, though a slow vault has not even been asked for it", async () => {
    await useWorkspace.getState().connect({ client: vault });
    render(<NotePage client={vault} path="library/welcome.md" />);
    await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
    const slow = (name: "read" | "updateProps") => {
      const real = vault[name].bind(vault) as (...args: unknown[]) => Promise<unknown>;
      vi.spyOn(vault, name).mockImplementation((async (...args: unknown[]) => {
        await new Promise((done) => setTimeout(done, 40));
        return real(...args);
      }) as never);
    };
    slow("read");
    slow("updateProps");
    // Two cells of a table, one after the other: the second waits for the first.
    void setValue("library/welcome.md", "mood", "calm");
    void setValue("library/welcome.md", "place", "home");
    let written: unknown;
    await act(async () => void (written = await writeWaiting()));
    expect(written).toMatchObject({ files: [], busy: false });
    vi.restoreAllMocks();
    const { text } = await vault.read("library/welcome.md");
    expect(text).toContain("mood: calm");
    expect(text).toContain("place: home");
  });

  it("names what could not be saved, and stops another vault or a new version there", async () => {
    await useWorkspace.getState().connect({ client: vault });
    const commit = vi.spyOn(vault, "commitEdits");
    const forget = registerWriter({ file: () => ({ path: "slides/talk.md", title: "Talk" }), flush: () => Promise.reject(new Error("disk full")), unsaved: () => true });
    expect(await writeEverything()).toEqual([{ path: "slides/talk.md", title: "Talk" }]);
    commit.mockClear();
    await expect(writeEverythingOrStop()).rejects.toThrow("“Talk” could not be saved, so nothing else was done.");
    expect(commit).not.toHaveBeenCalled();
    forget();
  });
});
