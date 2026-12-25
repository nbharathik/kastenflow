// The "…" menu of a chat: what it changed can be undone and looked at from here,
// also when a coding agent did the work.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Thread } from "../thread";
import { useSessionUi } from "./session-ui";
import { WriteMenu } from "./WriteMenu";

const thread = (over: Partial<Thread> = {}) => ({ id: "t9", streaming: false, changed: true, session: "S1", undone: false, ...over });
const openMenu = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Chat options" })));
const names = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

afterEach(cleanup);

describe("the chat's … menu", () => {
  it.each(["Claude", "Claude Code (CLI)"])("takes back what the chat changed, whoever answered (%s)", async (provider) => {
    render(<WriteMenu thread={thread({ provider })} />);
    await openMenu();
    expect(names()).toEqual([expect.stringMatching(/Undo this chat's changes/), expect.stringMatching(/See in History/), "What the AI saw"]);
    const before = useSessionUi.getState().undoAsked["t9"] ?? 0;
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Undo this chat's changes/ })));
    expect(useSessionUi.getState().undoAsked["t9"]).toBe(before + 1);
  });

  it("offers no undo for what is undone already, or while an answer is being written", async () => {
    render(<WriteMenu thread={thread({ undone: true })} />);
    await openMenu();
    expect(names()).toEqual([expect.stringMatching(/See in History/), "What the AI saw"]);
    cleanup();
    render(<WriteMenu thread={thread({ streaming: true })} />);
    await openMenu();
    expect(names()).toEqual([expect.stringMatching(/See in History/), "What the AI saw"]);
  });

  it("offers only what the AI saw for a chat that changed nothing", async () => {
    render(<WriteMenu thread={thread({ changed: false })} />);
    await openMenu();
    expect(names()).toEqual(["What the AI saw"]);
  });
});
