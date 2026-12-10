// In the window: the panels' code loads when the first one is opened, they sit beside the pages, and the chat
// dock counts the room they take.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { AppShell } from "../../../shell/AppShell";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { useChat } from "../store";
import { resetChat, scriptedChat } from "../test-kit";
import { forgetPageThreads } from "./page-thread";
import { usePanels } from "./state";

const SEED = {
  "library/plan.md": "---\ntitle: Plan\n---\nThe plan.\n",
  "library/notes.md": "---\ntitle: Notes\n---\nSome notes.\n",
};

beforeEach(() => {
  localStorage.clear();
  forgetPageThreads();
  usePanels.setState({ list: [] });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  useShell.setState({ chatOpen: false });
  Object.defineProperty(window, "innerWidth", { value: 1600, configurable: true, writable: true });
});
afterEach(cleanup);

async function openShell() {
  resetChat(scriptedChat());
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().openPath("library/plan.md"));
}

describe("the panels in the window", () => {
  it("are not there until one is opened, then sit beside the page, and go when closed", async () => {
    await openShell();
    expect(screen.queryByRole("complementary", { name: "AI panels" })).toBeNull();
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "AI panel" })));
    const column = await screen.findByRole("complementary", { name: "AI panels" }, { timeout: 20_000 });
    const region = within(column).getByRole("region", { name: "AI panel for Plan" });
    expect(await within(region).findByRole("textbox", { name: "Message" })).toBeTruthy();
    // The chat dock is not what opened, and no chat was made for it.
    expect(useShell.getState().chatOpen).toBe(false);
    expect(useChat.getState().active).toBeNull();
    await act(async () => fireEvent.click(within(region).getByRole("button", { name: "Close the AI panel" })));
    expect(screen.queryByRole("complementary", { name: "AI panels" })).toBeNull();
  });

  it("are counted in the room the chat dock shares with the pages", async () => {
    await openShell();
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "AI panel" })));
    await screen.findByRole("complementary", { name: "AI panels" }, { timeout: 20_000 });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Chat" })));
    const dock = await screen.findByRole("complementary", { name: "Chat dock" }, { timeout: 20_000 });
    expect(dock.getAttribute("data-layout")).toBe("docked");
    // 1000 px of room: the dock fits beside the pages alone, but not once the panels take 360 of it.
    const room = dock.parentElement!;
    Object.defineProperty(room, "clientWidth", { value: 1000, configurable: true });
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(dock.getAttribute("data-layout")).toBe("docked");
    Object.defineProperty(screen.getByRole("complementary", { name: "AI panels" }), "offsetWidth", { value: 360, configurable: true });
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(dock.getAttribute("data-layout")).toBe("expanded");
    // Hidden while the dock takes the area, the panels measure nothing: their width is not forgotten, so the layout does not flicker back.
    Object.defineProperty(screen.getByRole("complementary", { name: "AI panels" }), "offsetWidth", { value: 0, configurable: true });
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(dock.getAttribute("data-layout")).toBe("expanded");
  });
});
