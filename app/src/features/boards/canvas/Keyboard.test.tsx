// A whiteboard without a mouse: choosing, moving, connecting and writing one
// sticky after the other, and what a screen reader is told.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { usePrefs } from "../../workspace/prefs";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { boardInFront } from "./active";
import { joinByName } from "./state/by-keys";
import { rekeyBoard } from "./state/registry";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

const MAIN = "library/main.canvas";
const sticky = (id: string, x: number, y: number) => ({ id, type: "text", text: id, x, y, width: 260, height: 120 });
const SEED = {
  [MAIN]: JSON.stringify({ nodes: [sticky("one", 0, 0), sticky("two", 300, 0), sticky("three", 0, 200)], edges: [{ id: "e", fromNode: "one", toNode: "three" }], "x-kasten": { title: "Main" } }),
};

let vault: MemoryVault;

beforeAll(mockReactFlow);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useBoards.getState().load();
});
afterEach(() => {
  cleanup();
  rekeyBoard(MAIN);
  usePrefs.setState({ singleKeys: true });
});

async function open() {
  const view = render(<BoardCanvas path={MAIN} />);
  const board = await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(3));
  const chosen = () => [...view.container.querySelectorAll<HTMLElement>(".react-flow__node.selected")].map((el) => el.dataset.id).sort();
  /** What the board points a screen reader at. */
  const named = () => document.getElementById(board.getAttribute("aria-activedescendant") ?? "")?.getAttribute("aria-label") ?? null;
  /** Presses a key on the board; whether it was the board's. */
  const press = async (key: string, how: KeyboardEventInit = {}) => {
    let taken = false;
    await act(async () => {
      taken = !fireEvent.keyDown(board, { key, ...how });
    });
    return taken;
  };
  return { view, board, chosen, named, press };
}
const onDisk = () => vault.board(MAIN);
const texts = async () => (await onDisk()).nodes.map((n) => n.text);

describe("a board with the keys", () => {
  it("goes through the things with Tab and leaves past the last one", async () => {
    const { chosen, named, press } = await open();
    await press("Tab");
    expect(chosen()).toEqual(["one"]);
    expect(named()).toBe("Sticky: one, 1 connection, to “three”");
    await press("Tab");
    await press("Tab");
    expect(chosen()).toEqual(["three"]);
    expect(await press("Tab")).toBe(false);
    expect(await press("Tab", { shiftKey: true })).toBe(true);
    expect(chosen()).toEqual(["two"]);
  });

  it("lets go with Escape, and the next Tab then leaves the board", async () => {
    const { chosen, press } = await open();
    await press("Tab");
    await press("Escape");
    expect(chosen()).toEqual([]);
    expect(await press("Escape")).toBe(false);
    expect(await press("Tab")).toBe(true);
    // Straight to the tools, not to the buttons of what is on the board.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Select" }));
    expect(await press("Tab", { shiftKey: true })).toBe(false);
    expect(await press("Tab")).toBe(true);
    expect(chosen()).toEqual(["one"]);
  });

  it("goes to the bar over what is chosen with Alt+F10, and back with Escape", async () => {
    const { board, press } = await open();
    await press("Tab");
    expect(await press("F10", { altKey: true })).toBe(true);
    expect(document.activeElement?.closest(".kasten-selbar")).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(document.activeElement).toBe(board);
  });

  it("goes on after a deleted thing, takes no second one, and has back what undo brings", async () => {
    const { chosen, press } = await open();
    await press("Tab");
    await press("Tab");
    await press("Delete");
    expect(chosen()).toEqual([]);
    await press("Delete");
    await waitFor(async () => expect(await texts()).toEqual(["one", "three"]));
    await press("Tab");
    expect(chosen()).toEqual(["three"]);
    await press("z", { ctrlKey: true });
    await waitFor(() => expect(chosen()).toEqual(["two"]));
  });

  it("places a shape in the middle with Enter", async () => {
    const { press } = await open();
    await press("r");
    await press("Enter");
    await waitFor(async () => expect((await onDisk()).nodes.some((n) => n.shape === "rect")).toBe(true));
  });

  it("colours and stacks also where the figures and brackets need Shift or AltGr", async () => {
    const { press } = await open();
    await press("Tab");
    await press("&", { code: "Digit1" });
    await waitFor(async () => expect((await onDisk()).nodes[0]!.color).toBe("1"));
    await press("2", { code: "Digit2", shiftKey: true });
    await waitFor(async () => expect((await onDisk()).nodes[0]!.color).toBe("2"));
    await press("]", { code: "Digit9", ctrlKey: true, altKey: true, modifierAltGraph: true });
    await waitFor(async () => expect((await onDisk()).nodes.at(-1)!.id).toBe("one"));
  });

  it("answers the question about the trash", async () => {
    const { board, press } = await open();
    await press("Tab");
    await press(".");
    expect(document.activeElement?.getAttribute("role")).toBe("menuitem");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(board));
  });

  it("chooses with the arrows, more with Shift, and moves with Alt", async () => {
    const { chosen, press } = await open();
    await press("Tab");
    await press("ArrowRight");
    expect(chosen()).toEqual(["two"]);
    await press("ArrowLeft", { shiftKey: true });
    expect(chosen()).toEqual(["one", "two"]);
    await press("ArrowDown", { altKey: true });
    await waitFor(async () => expect((await onDisk()).nodes.map((n) => n.y)).toEqual([22, 22, 200]));
  });

  it("leaves Alt and the arrows to the app when nothing is chosen", async () => {
    const { press } = await open();
    expect(await press("ArrowLeft", { altKey: true })).toBe(false);
  });

  it("connects one thing to another, and goes to a connection to take it away", async () => {
    const { view, press } = await open();
    await press("Tab");
    await press("k");
    await press("ArrowRight");
    expect(view.container.querySelector(".kasten-key-link")).toBeTruthy();
    await press("Enter");
    await waitFor(async () => expect((await onDisk()).edges).toContainEqual(expect.objectContaining({ from: "one", to: "two" })));
    await press("k");
    await press("ArrowDown");
    await press("Escape");
    expect((await onDisk()).edges).toHaveLength(2);
    await press("j");
    await press("Delete");
    await waitFor(async () => expect((await onDisk()).edges).toHaveLength(1));
  });

  it("connects to a thing picked by its name", async () => {
    const { press } = await open();
    await press("Tab");
    act(() => useWorkspace.getState().go({ view: "boards", path: MAIN }));
    act(() => joinByName(boardInFront()!));
    fireEvent.click(await screen.findByRole("option", { name: /two/i }));
    await waitFor(async () => expect((await onDisk()).edges).toContainEqual(expect.objectContaining({ from: "one", to: "two" })));
    expect(screen.queryByRole("dialog", { name: "Connect to" })).toBeNull();
  });

  it("writes one sticky after the other, without losing a letter, and leaves no empty one", async () => {
    const { board, press } = await open();
    const field = () => screen.findByRole("textbox", { name: "Sticky text" }) as Promise<HTMLTextAreaElement>;
    await press("Tab");
    await press("ArrowRight");
    fireEvent.keyDown(board, { key: "Enter", ctrlKey: true });
    // Typed before the field is there: the letters are words, not keys of the board.
    for (const key of ["s", "c", " ", "g"]) fireEvent.keyDown(board, { key });
    let box = await field();
    await waitFor(() => expect(box.value).toBe("sc g"));
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    await waitFor(async () => expect(await field()).not.toBe(box));
    box = await field();
    expect((await onDisk()).nodes).toHaveLength(5);
    fireEvent.keyDown(box, { key: "Escape" });
    await waitFor(async () => expect(await texts()).toEqual(["one", "two", "three", "sc g"]));
    const made = (await onDisk()).nodes.at(-1)!;
    expect([made.x, made.y]).toEqual([584, 0]);
  });

  it("has no single letters when Settings turns them off, but the arrows and Enter", async () => {
    usePrefs.setState({ singleKeys: false });
    const { chosen, press } = await open();
    expect(await press("s")).toBe(false);
    expect(await press("x")).toBe(false);
    await press("Tab");
    expect(chosen()).toEqual(["one"]);
    await press("Enter");
    expect(await screen.findByRole("textbox", { name: "Sticky text" })).toBeTruthy();
  });
});
