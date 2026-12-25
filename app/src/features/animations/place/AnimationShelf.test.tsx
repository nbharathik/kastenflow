import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Trash } from "../../workspace/views/Trash";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { AnimationGallery } from "../GalleryDialog";
import { useAnimationDialog } from "../open";
import { AnimationShelf } from "./AnimationShelf";

let vault: MemoryVault;
beforeEach(async () => {
  vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\n![Ball](../assets/ball.animation.svg)\n" });
  useWorkspace.setState({ toasts: [] });
  useAnimationDialog.setState({ dialog: null });
  await useWorkspace.getState().connect({ client: vault });
  await vault.createAnimation({ settings: { title: "Ball", steps: [{ name: "Start", at: 0, seconds: 2 }] }, code: "circle();", still: "<g/>" });
  await vault.createAnimation({ settings: { title: "Wave" }, code: "line();", still: "<g/>" });
});
afterEach(cleanup);

describe("the animations in the Library", () => {
  it("say how long they are and where they are used, and open their panel", async () => {
    render(<AnimationShelf query="" onClear={() => {}} />);
    const list = await screen.findByRole("grid", { name: "Animations" });
    await within(list).findByText("2 s · 1 page");
    expect(within(list).getByText("Not used yet")).toBeTruthy();
    // Their stills were never drawn from the program.
    expect(within(list).getAllByText("The picture is out of date")).toHaveLength(2);
    fireEvent.click(within(list).getByText("Wave"));
    expect(useAnimationDialog.getState().dialog).toMatchObject({ kind: "panel", path: "assets/wave.animation.svg" });
  });

  it("are found by words, and an empty search can be cleared", async () => {
    const clear = vi.fn();
    const { rerender } = render(<AnimationShelf query="wav" onClear={clear} />);
    await screen.findByText("Wave");
    expect(screen.queryByText("Ball")).toBeNull();
    rerender(<AnimationShelf query="zebra" onClear={clear} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(clear).toHaveBeenCalled();
  });

  it("come back from the Trash view", async () => {
    await vault.trashAnimation("assets/wave.animation.svg");
    render(<Trash />);
    await screen.findByText("Wave");
    expect(screen.getByLabelText("Animation")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Restore" })));
    await waitFor(() => expect(screen.queryByText("Wave")).toBeNull());
    expect((await vault.animations()).map((one) => one.title)).toContain("Wave");
  });
});

describe("the gallery", () => {
  it("puts an own one in by its path, and keeps a ready-made one first", async () => {
    const insert = vi.fn();
    const close = vi.fn();
    render(<AnimationGallery request={{ insert }} onClose={close} />);
    const list = await screen.findByRole("grid", { name: "Animations" });
    await within(list).findByRole("rowgroup", { name: "Mathematics" });
    // A click only picks it.
    fireEvent.click(within(list).getByText("Ball"), { detail: 1 });
    expect(insert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    await waitFor(() => expect(insert).toHaveBeenCalledWith("assets/ball.animation.svg", "Ball"));
    const field = screen.getByRole("combobox", { name: "Find an animation" });
    fireEvent.change(field, { target: { value: "pendulum" } });
    await waitFor(() => expect(within(list).queryByText("Ball")).toBeNull());
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(2));
    const [path, title] = insert.mock.calls[1]!;
    expect((await vault.animations()).find((one) => one.path === path)?.title).toBe(title);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("opens the panel where nothing asked for one", async () => {
    render(<AnimationGallery request={{}} onClose={() => useAnimationDialog.getState().close()} />);
    await screen.findByRole("rowgroup", { name: "Yours" });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await waitFor(() => expect(useAnimationDialog.getState().dialog).toMatchObject({ kind: "panel", path: "assets/ball.animation.svg" }));
  });
});
