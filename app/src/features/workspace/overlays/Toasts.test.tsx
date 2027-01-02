import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useOcclusion } from "../../browser/occlusion";
import { SHOW_HOLD, holdForShow, useShowing } from "../../browser/show";
import { useWorkspace } from "../store";
import { TOAST_MS, Toasts } from "./Toasts";
import { noticeSpot } from "./use-notice-spot";

const texts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(() => {
  vi.useFakeTimers();
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Toasts", () => {
  it("lets a toast go after a while, but not while the pointer is on it", () => {
    render(<Toasts />);
    act(() => useWorkspace.getState().toast("Saved a copy"));
    const card = screen.getByText("Saved a copy").closest(".kasten-toast")!;
    fireEvent.pointerEnter(card);
    act(() => vi.advanceTimersByTime(TOAST_MS.plain * 3));
    expect(texts()).toEqual(["Saved a copy"]);
    fireEvent.pointerLeave(card);
    act(() => vi.advanceTimersByTime(TOAST_MS.plain - 1));
    expect(texts()).toEqual(["Saved a copy"]);
    act(() => vi.advanceTimersByTime(1));
    expect(texts()).toEqual([]);
  });

  it("stays longer when it offers an action, and runs it once", () => {
    const run = vi.fn();
    render(<Toasts />);
    act(() => useWorkspace.getState().toast("Moved “Plan” to the trash", { label: "Undo", run }));
    act(() => vi.advanceTimersByTime(TOAST_MS.plain + TOAST_MS.leave));
    expect(texts()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(run).toHaveBeenCalledOnce();
    expect(texts()).toEqual([]);
  });

  it("shows nothing over a slide show, takes no part of the window from a native view, and shows what waited once it ends", () => {
    useOcclusion.setState({ holds: {}, areas: {} });
    useShowing.setState({ count: 0 });
    render(<Toasts />);
    let done = () => {};
    act(() => void (done = holdForShow()));
    act(() => useWorkspace.getState().toast("Saved a copy"));
    expect(screen.queryByText("Saved a copy")).toBeNull();
    // Only the show's own hold is on the window: the toasts add none.
    expect(Object.keys(useOcclusion.getState().holds)).toEqual([SHOW_HOLD]);
    act(() => done());
    expect(screen.getByText("Saved a copy")).toBeTruthy();
  });

  it("closes with its button, and the store keeps at most three", () => {
    render(<Toasts />);
    act(() => {
      for (const n of [1, 2, 3, 4]) useWorkspace.getState().toast(`Note ${n}`);
    });
    expect(texts()).toEqual(["Note 2", "Note 3", "Note 4"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]!);
    act(() => vi.advanceTimersByTime(TOAST_MS.leave));
    expect(texts()).toEqual(["Note 3", "Note 4"]);
  });

  it("shows the latest of several failures, and the others when asked", () => {
    render(<Toasts />);
    act(() => useWorkspace.getState().toast("The first went wrong", "failed"));
    act(() => useWorkspace.getState().toast("The second went wrong", "failed"));
    expect(screen.queryByText("The first went wrong")).toBeNull();
    expect(screen.getByText("The second went wrong")).toBeTruthy();
    expect(screen.getByText("1 more thing went wrong")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByText("The first went wrong")).toBeTruthy();
    expect(screen.queryByText(/more thing/)).toBeNull();
  });
});

describe("where the notices go", () => {
  const place = (el: Element, left: number, top: number, right: number, bottom: number) =>
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue({ left, top, right, bottom, width: right - left, height: bottom - top } as DOMRect);

  beforeEach(() => {
    document.body.innerHTML = '<aside class="kasten-chat-dock"><div class="kasten-chat-composer"></div></aside>';
    vi.stubGlobal("innerWidth", 1366);
    vi.stubGlobal("innerHeight", 768);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("is beside an open chat, above its box where there is no room, and the corner otherwise", () => {
    const dock = document.querySelector("aside")!;
    const box = document.querySelector(".kasten-chat-composer")!;
    place(dock, 946, 40, 1366, 744);
    place(box, 958, 640, 1354, 732);
    expect(noticeSpot(60, false)).toEqual({ right: 1366 - 946 + 14 });
    // The chat has the whole window.
    place(dock, 0, 40, 1366, 744);
    expect(noticeSpot(60, false)).toEqual({ bottom: 768 - 640 + 8 });
    // The corner beside the sidebar has nothing in it.
    place(box, 958, 640, 1354, 732);
    expect(noticeSpot(60, true)).toBeNull();
    box.remove();
    expect(noticeSpot(60, false)).toBeNull();
  });

  it("is beside both chats when both are open, or above the one in the corner where there is no room for that", () => {
    document.body.innerHTML = '<aside class="kasten-chat-dock" data-chat="popup"><div class="kasten-chat-composer"></div></aside><aside class="kasten-chat-dock" data-chat="side"><div class="kasten-chat-composer"></div></aside>';
    const [mini, main] = document.querySelectorAll(".kasten-chat-dock");
    const [small, large] = document.querySelectorAll(".kasten-chat-composer");
    place(main!, 946, 40, 1366, 768);
    place(large!, 958, 660, 1354, 756);
    place(mini!, 554, 160, 934, 716);
    place(small!, 566, 610, 922, 704);
    expect(noticeSpot(60, false)).toEqual({ right: 1366 - 554 + 14 });
    place(mini!, 300, 160, 680, 716);
    place(small!, 312, 610, 668, 704);
    expect(noticeSpot(60, false)).toEqual({ bottom: 768 - 660 + 8 });
  });

  it("is above the bar for picked rows, which stays at the foot", () => {
    document.body.innerHTML = '<div class="ui-pickbar"></div>';
    const bar = document.querySelector(".ui-pickbar")!;
    place(bar, 600, 700, 1050, 740);
    expect(noticeSpot(60, false)).toEqual({ bottom: 768 - 700 + 8 });
    // One that does not reach under the notices is in nobody's way.
    place(bar, 300, 700, 900, 740);
    expect(noticeSpot(60, false)).toBeNull();
  });

  it("does not move as a notice is pressed, so that the press on Undo arrives", async () => {
    document.body.innerHTML = '<button class="kasten-ai-button"></button><button id="page"></button>';
    const ai = document.querySelector(".kasten-ai-button")!;
    place(ai, 1310, 712, 1350, 752);
    useWorkspace.setState({ toasts: [] });
    render(<Toasts />);
    act(() => useWorkspace.getState().toast("Moved it", { label: "Undo", run: () => true }));
    const notices = screen.getByRole("region", { name: "Notices" });
    expect(notices.style.bottom).toBe("64px");
    place(ai, 1310, 600, 1350, 640);
    act(() => screen.getByRole("button", { name: "Undo" }).focus());
    expect(notices.style.bottom).toBe("64px");
    act(() => document.getElementById("page")!.focus());
    expect(notices.style.bottom).toBe("176px");
  });

  it("is above the open backup popover", () => {
    document.body.innerHTML = '<div class="kasten-backup-popover"></div>';
    place(document.querySelector(".kasten-backup-popover")!, 1016, 500, 1356, 740);
    expect(noticeSpot(60, false)).toEqual({ bottom: 768 - 500 + 8 });
    expect(noticeSpot(60, true)).toBeNull();
  });
});
