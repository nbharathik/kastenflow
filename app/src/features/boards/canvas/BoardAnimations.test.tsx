// Animations on a whiteboard: a picture card of an `.animation.svg` is a still until it is picked or pointed at, the board keeps its
// drags and its keys, and any other picture card is as it was.

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

vi.mock("../../animations/VaultAnimation", () => ({
  VaultAnimation: ({ path, still }: { path: string; still?: boolean }) => (
    <div className="ka" tabIndex={0} data-path={path} data-still={still}>
      <div className="ka-picture" />
    </div>
  ),
}));

let vault: MemoryVault;
let board: string;
let animation: string;

beforeAll(mockReactFlow);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  URL.createObjectURL = vi.fn(() => "blob:picture");
  URL.revokeObjectURL = vi.fn();
  vault = new MemoryVault({});
  animation = (await vault.createAnimation({ settings: { title: "Pendulum", width: 960, height: 540 }, code: "circle();" })).path;
  const photo = await vault.saveAsset("photo.png", new Uint8Array([1]));
  board = await vault.createBoard("Map", null);
  await vault.addToBoard(board, [animation, photo]);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useBoards.getState().load();
});
afterEach(cleanup);

async function open() {
  const view = render(<BoardCanvas path={board} />);
  await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
  const card = view.container.querySelector<HTMLElement>(".kasten-animation-card")!;
  return { view, card, node: card.closest<HTMLElement>(".react-flow__node")!, living: () => card.querySelector<HTMLElement>(".ka") };
}

describe("an animation on a whiteboard", () => {
  it("is a still until it is picked; other pictures stay plain", async () => {
    const { view, node, living } = await open();
    await waitFor(() => expect(living()?.dataset).toMatchObject({ path: animation, still: "true" }));
    expect(view.container.querySelectorAll(".kasten-image")).toHaveLength(2);
    expect(view.container.querySelectorAll(".kasten-animation-card")).toHaveLength(1);
    fireEvent.click(node);
    await waitFor(() => expect(living()?.dataset).toMatchObject({ still: "false" }));
    expect(await view.findByRole("toolbar", { name: "Animation" })).toBeTruthy();
  });

  it("is touched only after a double click, and its keys are the board's again after Escape", async () => {
    const { card, node, living } = await open();
    const count = async () => (await vault.board(board)).nodes.length;
    fireEvent.click(node);
    await waitFor(() => expect(living()?.dataset.still).toBe("false"));
    expect(card.classList).not.toContain("is-inside");
    fireEvent.doubleClick(card);
    expect(card.classList).toContain("is-inside");
    await waitFor(() => expect(document.activeElement).toBe(living()));
    fireEvent.keyDown(living()!, { key: "Delete" });
    fireEvent.keyDown(living()!, { key: "Escape" });
    expect(card.classList).not.toContain("is-inside");
    expect(await count()).toBe(2);
    expect(document.activeElement?.className).toContain("kasten-board");
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Delete" }));
    await waitFor(async () => expect(await count()).toBe(1));
  });
});
