// The page's own way to open its AI panel: a button in the page's actions, pressed while the panel is open.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SEED } from "../features/boards/map-fixtures";
import { usePanels } from "../features/chat/panels/state";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { useWorkspace } from "../features/workspace/store";
import { TopBar } from "./TopBar";

const PAGE = "projects/trip/pages/seaside.md";

async function show(path = PAGE) {
  await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
  useWorkspace.getState().openPath(path);
  render(<TopBar pane={useWorkspace.getState().layout.panes[0]!} first />);
}

beforeEach(() => {
  localStorage.clear();
  usePanels.setState({ list: [] });
});
afterEach(cleanup);

describe("the AI panel button of a page", () => {
  it("opens the page's panel, and a second press closes it again", async () => {
    await show();
    const button = screen.getByRole("button", { name: "AI panel" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    await act(async () => fireEvent.click(button));
    expect(usePanels.getState().list.map((p) => p.path)).toEqual([PAGE]);
    expect(screen.getByRole("button", { name: "AI panel" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "AI panel" })));
    expect(usePanels.getState().list).toEqual([]);
    expect(screen.getByRole("button", { name: "AI panel" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("says plainly that the limit is reached when three others are open", async () => {
    await show();
    usePanels.setState({
      list: ["a", "b", "c"].map((k) => ({ key: k, path: `library/${k}.md`, ask: 0, again: 0, collapsed: false })),
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "AI panel" })));
    expect(usePanels.getState().list).toHaveLength(3);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("3 AI panels are open, the most at once. Close one to open another.");
  });
});
