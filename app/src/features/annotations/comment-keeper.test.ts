// Words written on a highlight are saved or wait: never gone.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { commentKeeper, draftOf } from "./comment-keeper";

const toasts = () => useWorkspace.getState().toasts;
beforeEach(() => useWorkspace.setState({ toasts: [] }));

describe("a comment being written", () => {
  it("is saved once, however often its box is left, and is no draft any more", async () => {
    const save = vi.fn(async (_: string) => true);
    const keeper = commentKeeper({ key: "once", saved: "", save });
    keeper.write("why it matters ");
    expect(draftOf("once")).toBe("why it matters ");
    expect(await Promise.all([keeper.keep(), keeper.keep()])).toEqual([true, true]);
    await keeper.keep();
    expect(save.mock.calls).toEqual([["why it matters"]]);
    expect(draftOf("once")).toBeUndefined();
  });

  it("saves nothing when nothing changed, and an emptied one as empty", async () => {
    const save = vi.fn(async (_: string) => true);
    const keeper = commentKeeper({ key: "same", saved: "as it was", save });
    keeper.write("as it was ");
    await keeper.keep();
    expect(save).not.toHaveBeenCalled();
    keeper.write("");
    await keeper.keep();
    expect(save).toHaveBeenCalledWith("");
  });

  it("waits when it could not be saved, shows again, and can be tried again", async () => {
    let full = true;
    const save = vi.fn(async (_: string) => {
      if (full) throw new Error("The disk is full");
      return true;
    });
    const keeper = commentKeeper({ key: "full", saved: "", save });
    keeper.write("long thoughts");
    expect(await keeper.keep()).toBe(false);
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]).toMatchObject({ failed: true, action: { label: "Try again" } });
    expect(toasts()[0]!.details).toContain("The disk is full");
    expect(toasts()[0]!.details).toContain("long thoughts");
    // The box opened anew has the words.
    expect(commentKeeper({ key: "full", saved: "", save }).start).toBe("long thoughts");
    full = false;
    await toasts()[0]!.action!.run();
    expect(save).toHaveBeenLastCalledWith("long thoughts");
    expect(draftOf("full")).toBeUndefined();
  });

  it("takes false and null for a failure, and says it once with the reason the call gave", async () => {
    const keeper = commentKeeper({
      key: "said",
      saved: "",
      save: async () => {
        useWorkspace.getState().toast("The highlight was not changed: busy", "failed");
        return null;
      },
    });
    keeper.write("words");
    expect(await keeper.keep()).toBe(false);
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]!.details).toContain("busy");
  });

  it("does not put an old failure over newer words", async () => {
    let fail = true;
    const save = vi.fn(async (_: string) => !fail);
    const keeper = commentKeeper({ key: "newer", saved: "", save });
    keeper.write("first");
    await keeper.keep();
    const old = toasts()[0]!.action!;
    fail = false;
    keeper.write("first and second");
    await keeper.keep();
    await old.run();
    expect(save.mock.calls.map(([text]) => text)).toEqual(["first", "first and second"]);
  });

  it("saves what was written while it was being saved, after it", async () => {
    const order: string[] = [];
    let go = () => {};
    const save = (text: string) => new Promise<boolean>((done) => (go = () => (order.push(text), done(true))));
    const keeper = commentKeeper({ key: "during", saved: "", save });
    keeper.write("one");
    const first = keeper.keep();
    keeper.write("one two");
    const second = keeper.keep();
    await Promise.resolve();
    go();
    await first;
    await new Promise((r) => setTimeout(r));
    go();
    expect(await second).toBe(true);
    expect(order).toEqual(["one", "one two"]);
    expect(draftOf("during")).toBeUndefined();
  });

  it("does not put the words of a new highlight in the next box while they are being saved, unless that fails", async () => {
    let answer = (_ok: boolean) => {};
    const save = vi.fn((_text: string) => new Promise<boolean>((done) => (answer = done)));
    const keeper = commentKeeper({ key: "fresh", saved: "", save, fresh: true });
    keeper.write("mine");
    const keeping = keeper.keep();
    expect(draftOf("fresh")).toBeUndefined();
    answer(false);
    expect(await keeping).toBe(false);
    expect(draftOf("fresh")).toBe("mine");
  });
});
