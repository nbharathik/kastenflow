// The review's summary: nothing is sent before the press, then one request
// with the review's text; it can be stopped, and says plainly what went wrong.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useChat } from "../chat/store";
import { CLAUDE, resetChat, scriptedChat } from "../chat/test-kit";
import { SummaryButton } from "./SummaryButton";

const opened = vi.hoisted(() => vi.fn());
vi.mock("../chat/actions", () => ({ openProviders: opened }));

let chat: ReturnType<typeof scriptedChat>;
const onSummary = vi.fn();
const show = () => render(<SummaryButton title="Weekly review" review={async () => ({ markdown: "## Written\n\n- Kiln plan", from: ["library/kiln.md"] })} onSummary={onSummary} />);
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  onSummary.mockReset();
  opened.mockReset();
  chat = scriptedChat();
  resetChat(chat);
  useChat.setState({ providers: [CLAUDE] });
});
afterEach(cleanup);

it("sends nothing until pressed, then the review once", async () => {
  chat.answer = "  You planned the kiln. ";
  show();
  expect(screen.getByRole("button", { name: "Write a summary" }).getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
  expect(screen.getByRole("status").textContent).toContain("Sends the text of this review");
  expect(chat.writes).toEqual([]);
  await press("Write a summary");
  await vi.waitFor(() => expect(onSummary).toHaveBeenCalledWith("You planned the kiln."));
  expect(chat.writes).toMatchObject([{ provider: CLAUDE.name, action: "ask", title: "Weekly review", from: ["library/kiln.md"], selection: "## Written\n\n- Kiln plan", before: "", after: "" }]);
  expect(await screen.findByText(/Summary written/)).toBeTruthy();
});

it("can be stopped, and gives nothing then", async () => {
  chat.holdNext();
  show();
  await press("Write a summary");
  await vi.waitFor(() => expect(chat.writes).toHaveLength(1));
  await press("Stop");
  await act(() => new Promise((done) => setTimeout(done, 30)));
  expect(onSummary).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Write a summary" })).toBeTruthy();
});

it("says why it was not written", async () => {
  chat.failNext("The key was refused");
  show();
  await press("Write a summary");
  expect((await screen.findByRole("alert")).textContent).toBe("The summary was not written. The key was refused");
  expect(onSummary).not.toHaveBeenCalled();
});

it("leads to the AI settings when no provider is set up", async () => {
  useChat.setState({ providers: [] });
  show();
  await press("Write a summary");
  fireEvent.click(await screen.findByRole("button", { name: "Set up AI" }));
  await vi.waitFor(() => expect(opened).toHaveBeenCalled());
  expect(chat.writes).toEqual([]);
});
