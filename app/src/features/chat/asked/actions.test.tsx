// What stands under an answer: Replace and Insert below only where it was
// asked about a passage, and after a reload as long as the question has it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { selectionChip } from "../selection/chip";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import type { Answer } from "../thread";
import { AnswerActions } from "../view/AnswerActions";
import { EXPLAIN } from "./asked";

const placed = vi.hoisted(() => ({ placeAsked: vi.fn(async () => true), insertInPage: vi.fn(() => true) }));
vi.mock("./place", () => placed);

let chat: Scripted;
const store = () => useChat.getState();
const names = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);

async function answered(question: string, about: boolean) {
  const id = store().start({ open: true });
  if (about) store().keepSelection(id, selectionChip({ source: { kind: "page", path: "library/plan.md" }, text: "Some *words*", title: "Plan" }, true));
  await act(async () => void (await store().send(id, question)));
  const turn = `turn-${chat.requests.length}`;
  act(() => {
    chat.emit({ chat: id, turn, kind: "text", text: "Fewer words" });
    chat.emit({ chat: id, turn, kind: "done" });
  });
  render(<AnswerActions answer={store().threads[id]!.messages.at(-1) as Answer} thread={id} />);
}

beforeEach(async () => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await store().loadProviders();
});
afterEach(cleanup);

describe("the actions under an answer", () => {
  it("lead with Replace and Insert below when a passage was asked about", async () => {
    await answered("Make this shorter. Answer with the new text only.", true);
    expect(names()).toEqual(["Replace", "Insert below", "Copy", "Try again", "More"]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Replace" })));
    expect(placed.placeAsked).toHaveBeenCalledWith(expect.objectContaining({ path: "library/plan.md", letters: expect.arrayContaining(["Somewords"]) }), "Fewer words", "replace");
  });

  it("have neither for any other question, nor for an explanation", async () => {
    await answered("What is next?", false);
    expect(names()).toEqual(["Copy", "Try again", "More"]);
    cleanup();
    await answered(EXPLAIN, true);
    expect(names()).toEqual(["Copy", "Try again", "More"]);
  });

  it("offer no page to insert in when none is in front", async () => {
    await answered("What is next?", false);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.queryByRole("menuitem", { name: "Insert in page" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Copy as Markdown" })).toBeTruthy();
  });
});
