// The bar over words selected in a PDF: a colour or a key highlights, and a
// comment being typed is never thrown away.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { SelectionBar } from "./SelectionBar";

const onPick = vi.fn(async (_color: string, _comment: string | null): Promise<object | null> => ({}));
const onClose = vi.fn();
const show = () => render(<SelectionBar anchor={{ left: 10, top: 10, width: 40, height: 12 }} bounds={document.body} onPick={onPick} onClose={onClose} />);
const type = (text: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Comment" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Comment" }), { target: { value: text } });
};

// The test window lays nothing out: the pane gets a size, or the selection would be out of its view.
Object.defineProperties(document.body, { clientWidth: { value: 800, configurable: true }, clientHeight: { value: 600, configurable: true } });

beforeEach(() => {
  localStorage.clear();
  onPick.mockClear();
  onClose.mockClear();
  usePrefs.setState({ singleKeys: true });
  useWorkspace.setState({ toasts: [] });
});
afterEach(cleanup);

describe("the selection bar", () => {
  it("highlights by a press and by a key, and shows the keys that work", () => {
    show();
    expect(screen.getByRole("button", { name: "Highlight green" }).title).toBe("Green (2)");
    fireEvent.keyDown(document.body, { key: "2" });
    expect(onPick).toHaveBeenLastCalledWith("green", null);
    act(() => usePrefs.setState({ singleKeys: false }));
    expect(screen.getByRole("button", { name: "Highlight green" }).title).toBe("Green (Alt+2)");
    fireEvent.keyDown(document.body, { key: "3" });
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it("opens the comment with C", () => {
    show();
    fireEvent.keyDown(document.body, { key: "c" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Comment" }));
  });

  it.each([
    ["Escape", () => fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" })],
    ["a press beside it", () => fireEvent.pointerDown(document.documentElement)],
    ["being taken away", cleanup],
    ["the window closing", () => fireEvent(window, new Event("pagehide"))],
  ])("keeps the highlight with what was typed on %s, once", async (_, leave) => {
    localStorage.setItem("kasten.highlight.color", "pink");
    show();
    type("why it matters");
    leave();
    cleanup();
    await vi.waitFor(() => expect(onPick.mock.calls).toEqual([["pink", "why it matters"]]));
  });

  it("just closes when nothing was typed", () => {
    show();
    type("  ");
    fireEvent.keyDown(document.body, { key: "Escape" });
    cleanup();
    expect(onPick).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the words when the highlight could not be made, for another try and the next comment", async () => {
    onPick.mockResolvedValueOnce(null);
    show();
    type("long thoughts");
    fireEvent.keyDown(document.body, { key: "Escape" });
    cleanup();
    await vi.waitFor(() => expect(useWorkspace.getState().toasts).toHaveLength(1));
    show();
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("long thoughts");
    cleanup();
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledTimes(2));
  });
});
