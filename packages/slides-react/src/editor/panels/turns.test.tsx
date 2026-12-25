// The place at the right of the slide: a panel, the assistant or the deck notes, one at a time, and the focus that comes back.

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { audit, installAuditEnvironment } from "../focus/audit-kit.tsx";

beforeAll(installAuditEnvironment);
beforeEach(() => localStorage.clear());
afterEach(cleanup);

const panel = () => screen.queryByRole("complementary", { name: "Side panel" });
const assistant = () => screen.queryByRole("complementary", { name: "Assistant" });

describe("the place at the right", () => {
  it("has nothing in it until something is asked for, then the last one asked for", async () => {
    const { ui } = await audit();
    expect([panel(), assistant()]).toEqual([null, null]);
    act(() => ui.openPanel("format"));
    act(() => ui.openDock("ai"));
    expect(panel()).toBeNull();
    expect(assistant()?.parentElement?.className).toContain("ks-body");
    act(() => ui.openPanel("comments"));
    expect(assistant()).toBeNull();
    expect(panel()?.closest(".ks-body")).toBe(document.querySelector(".ks-body"));
  });

  it("gives the focus back to what had it before the first one opened", async () => {
    const { ui, list } = await audit();
    act(() => list().focus());
    act(() => ui.openPanel("format"));
    act(() => ui.openDock("ai"));
    const close = screen.getByRole("button", { name: "Close" });
    act(() => close.focus());
    fireEvent.click(close);
    expect(assistant()).toBeNull();
    expect(document.activeElement).toBe(list());
  });

  it("leaves the focus alone when the person was not in it, and gives it to the slide when its opener is gone", async () => {
    const { ui, stage, list } = await audit();
    act(() => list().focus());
    act(() => ui.openPanel("format"));
    act(() => stage().focus());
    act(() => ui.openPanel(null));
    expect(document.activeElement).toBe(stage());
    const opener = document.createElement("button");
    document.body.append(opener);
    act(() => opener.focus());
    act(() => ui.openPanel("format"));
    opener.remove();
    act(() => screen.getByRole("button", { name: "Close panel" }).focus());
    act(() => ui.openPanel(null));
    expect(document.activeElement).toBe(stage());
  });

  it("gives the focus to the head of what takes the place of the panel it was in", async () => {
    const { ui, list } = await audit();
    const inside = () => document.querySelector<HTMLElement>(".ks-sp-body button")!;
    act(() => list().focus());
    act(() => ui.openPanel("format"));
    act(() => inside().focus());
    act(() => ui.openPanel("transitions"));
    expect(document.activeElement?.textContent).toBe("Transitions");
    act(() => ui.openDock("ai"));
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Assistant" }));
    act(() => ui.openPanel("steps"));
    expect(document.activeElement?.textContent).toBe("Steps");
    // It is still the one who had it first that gets it back.
    act(() => ui.openPanel(null));
    expect(document.activeElement).toBe(list());
    // Somewhere else, a swap moves nothing.
    act(() => ui.openPanel("format"));
    act(() => ui.openPanel("steps"));
    expect(document.activeElement).toBe(list());
  });
});
