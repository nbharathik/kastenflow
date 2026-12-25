import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { loadHidden } from "../../hidden-from-ai/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { ContextChips } from "../view/ContextChips";
import { WriteMenu } from "../view/WriteMenu";

const note = (title: string) => `---\nid: ${title}\ntitle: ${title}\n---\nText.\n`;
let vault: MemoryVault;
let chat: Scripted;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ "library/plan.md": note("Plan"), "library/diary.md": note("Diary") });
  await useWorkspace.getState().connect({ client: vault });
  await loadHidden();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await useChat.getState().loadProviders();
});
afterEach(cleanup);

const start = () => useChat.getState().start({ id: "t1", open: true, follow: false, context: [{ kind: "note", label: "Plan", ref: ["library/plan.md"], origin: "added" }] });

async function openDialog(id: string) {
  render(<WriteMenu thread={useChat.getState().threads[id]!} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Chat options" })));
  await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "What the AI saw" })));
  return screen.findByRole("dialog", { name: "What the AI saw" });
}

it("says so when nothing was sent", async () => {
  const dialog = await openDialog(start());
  expect(dialog.textContent).toContain("No pages were sent in this chat");
});

it("lists a page that was sent, marks it once it is hidden, and opens it", async () => {
  const id = start();
  await useChat.getState().send(id, "What is next?");
  const dialog = await openDialog(id);
  expect(screen.getAllByRole("row")).toHaveLength(1);
  expect(dialog.textContent).toContain("Plan");
  expect(dialog.textContent).toContain("Claude");
  expect(dialog.textContent).not.toContain("Hidden now");
  await act(async () => {
    await vault.setHiddenFromAi("library/plan.md", true);
    await loadHidden();
  });
  expect(dialog.textContent).toContain("Hidden now");
  // By the keys alone.
  const list = screen.getByRole("grid");
  list.focus();
  await act(async () => fireEvent.keyDown(list, { key: "Home" }));
  await act(async () => fireEvent.keyDown(list, { key: "Enter" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(useWorkspace.getState().place.path).toBe("library/plan.md");
});

it("marks a chip whose page is hidden, in words", async () => {
  await vault.setHiddenFromAi("library/plan.md", true);
  await loadHidden();
  const id = start();
  render(<ContextChips thread={useChat.getState().threads[id]!} page={null} />);
  expect(screen.getByRole("img", { name: "Hidden from AI, so it will not be sent" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Hidden from AI, so it will not be sent");
});
