// The page's own way to open its AI panel: an entry in the page's menu, ticked while the panel is open.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SEED } from "../features/boards/map-fixtures";
import { usePanels } from "../features/chat/panels/state";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { useWorkspace } from "../features/workspace/store";
import { TopBar } from "./TopBar";

const PAGE = "projects/trip/pages/seaside.md";

/** The entry, in the page's menu as it opens now. */
async function entry() {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Page options" })));
  return screen.findByRole("menuitemcheckbox", { name: "AI panel beside this page" });
}

async function show(path = PAGE) {
  await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
  useWorkspace.getState().openPath(path);
  render(<TopBar pane={useWorkspace.getState().layout.panes[0]!} />);
}

beforeEach(() => {
  localStorage.clear();
  usePanels.setState({ list: [] });
});
afterEach(cleanup);

describe("the AI panel of a page", () => {
  it("is opened from the page's menu, and closed there again", async () => {
    await show();
    const off = await entry();
    expect(off.getAttribute("aria-checked")).toBe("false");
    await act(async () => fireEvent.click(off));
    expect(usePanels.getState().list.map((p) => p.path)).toEqual([PAGE]);
    const on = await entry();
    expect(on.getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(on));
    expect(usePanels.getState().list).toEqual([]);
  });

  it("has no button of its own in the bar: the window's two chats have theirs", async () => {
    await show();
    expect(screen.queryByRole("button", { name: /\bAI\b/ })).toBeNull();
  });

  it("says plainly that the limit is reached when three others are open", async () => {
    await show();
    usePanels.setState({
      list: ["a", "b", "c"].map((k) => ({ key: k, path: `library/${k}.md`, ask: 0, again: 0, collapsed: false })),
    });
    await act(async () => fireEvent.click(await entry()));
    expect(usePanels.getState().list).toHaveLength(3);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("3 AI panels are open, the most at once. Close one to open another.");
  });
});
