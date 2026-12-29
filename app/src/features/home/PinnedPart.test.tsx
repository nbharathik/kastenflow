// "Show on Home": what is pinned, in the person's order, for each vault its own.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { openItems } from "../../shell/open-menu";
import { useOpenMenu } from "../../shell/open-menu/store";
import { useWorkspace } from "../workspace/store";
import { followPins, homePins, isOnHome, MOST_PINS, showOnHome, useHomePins } from "./home-pins";
import { PinnedPart } from "./PinnedPart";

const note = (path: string, title: string) => ({ path, title, kind: "page", icon: null, excerpt: "", modified: 1, props: {}, tags: [], project: null, parent: null, id: null }) as unknown as NoteMeta;
const names = () => within(screen.getByRole("region", { name: "Pinned" })).getAllByRole("listitem").map((li) => li.textContent);

beforeEach(() => {
  localStorage.clear();
  useHomePins.setState({ paths: [], of: null });
  useWorkspace.setState({ client: null, notes: [note("library/a.md", "Alpha"), note("library/b.md", "Beta")], toasts: [] });
});
afterEach(cleanup);

describe("Home's pinned things", () => {
  it("draw nothing until there is one, come from the menu and go back with Undo", async () => {
    const view = render(<PinnedPart />);
    expect(view.container.textContent).toBe("");
    const item = (label: string) => openItems("library/a.md").find((one) => one !== "divider" && "label" in one && one.label === label);
    act(() => (item("Show on Home") as { onSelect(): void }).onSelect());
    expect(names()).toEqual(["Alpha"]);
    expect(item("Take off Home")).toBeTruthy();
    act(() => (item("Take off Home") as { onSelect(): void }).onSelect());
    expect(isOnHome("library/a.md")).toBe(false);
    await act(async () => useWorkspace.getState().toasts.at(-1)!.action!.run());
    expect(names()).toEqual(["Alpha"]);
  });

  it("keep the person's order, changed with Alt and the arrows or from the row's menu", () => {
    showOnHome("library/a.md", true);
    showOnHome("library/b.md", true);
    render(<PinnedPart />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Beta" }), { key: "ArrowUp", altKey: true });
    expect(names()).toEqual(["Beta", "Alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "More for Beta" }));
    const { target, more } = useOpenMenu.getState().menu!;
    expect(target).toBe("library/b.md");
    expect(more!.map((one) => [one.label, one.disabled])).toEqual([["Move up", true], ["Move down", false]]);
    act(() => more![1]!.onSelect());
    expect(names()).toEqual(["Alpha", "Beta"]);
  });

  it("follow what moves, leave out what is gone, and stop at the most", () => {
    showOnHome("library/a.md", true);
    followPins(new Map([["library/a.md", "library/b.md"]]));
    expect(homePins()).toEqual(["library/b.md"]);
    for (let i = 0; i < MOST_PINS; i++) showOnHome(`library/gone${i}.md`, true);
    expect(homePins()).toHaveLength(MOST_PINS);
    expect(showOnHome("library/a.md", true)).toBe(false);
    render(<PinnedPart />);
    expect(names()).toEqual(["Beta"]);
  });
});
