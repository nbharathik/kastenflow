import { describe, expect, it } from "vitest";

import type { SaveOutcome } from "../host.ts";
import { SaveQueue } from "./save.ts";
import type { SaveState } from "./types.ts";

function setup() {
  const state = { text: "one", saved: [] as string[], resolve: [] as Array<(outcome: SaveOutcome) => void>, reports: [] as SaveState[] };
  const queue = new SaveQueue({
    host: {
      save: (text) => {
        state.saved.push(text);
        return new Promise<SaveOutcome>((resolve) => state.resolve.push(resolve));
      },
    },
    text: () => state.text,
    report: (s) => state.reports.push(s),
    delay: 1000,
  });
  queue.markClean("one");
  return { state, queue };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("a conflict newer than the save in flight", () => {
  it("stays until resolved and is not shown as Saved when the older save succeeds", async () => {
    const { state, queue } = setup();
    state.text = "two";
    const first = queue.flush();
    await tick();
    queue.hold("theirs");
    state.resolve[0]!({ status: "saved" });
    await first;
    expect(queue.conflicted).toBe(true);
    expect(state.reports.at(-1)).toEqual({ status: "conflict", theirs: "theirs" });
    expect(state.reports.some((s) => s.status === "saved")).toBe(false);
  });
});

describe("the echo of our own save", () => {
  it("is ours while the write is still on its way, so it is no conflict with ourselves", async () => {
    const { state, queue } = setup();
    state.text = "two";
    const first = queue.flush();
    await tick();
    // The file watcher tells of the new file before the host has answered the save.
    expect(queue.isOwn("two")).toBe(true);
    expect(queue.isOwn("other")).toBe(false);
    state.resolve[0]!({ status: "saved" });
    await first;
    expect(queue.isOwn("two")).toBe(true);
    expect(queue.conflicted).toBe(false);
  });

  it("is no longer ours as a pending text once the write has failed", async () => {
    const { state, queue } = setup();
    state.text = "two";
    const first = queue.flush();
    await tick();
    state.resolve[0]!({ status: "conflict", theirs: "theirs", copy: "c" } as SaveOutcome);
    await first;
    expect(queue.isOwn("two")).toBe(false);
  });
});

describe("flush", () => {
  it("resolves for a caller who asked during a write only after the save of the changes made meanwhile", async () => {
    const { state, queue } = setup();
    state.text = "two";
    const first = queue.flush();
    await tick();
    expect(state.saved).toEqual(["two"]);
    // Changed while the first write is on its way, then asked to save.
    state.text = "three";
    let second = false;
    void queue.flush().then(() => (second = true));
    state.resolve[0]!({ status: "saved" });
    await tick();
    expect(state.saved).toEqual(["two", "three"]);
    expect(second).toBe(false);
    state.resolve[1]!({ status: "saved" });
    await first;
    await tick();
    expect(second).toBe(true);
    expect(queue.isOwn("three")).toBe(true);
  });
});

describe("what is not saved", () => {
  it("is what is neither in the file nor in the copy a conflict made", async () => {
    const { state, queue } = setup();
    expect(queue.unsaved).toBe(false);
    state.text = "two";
    expect(queue.unsaved).toBe(true);
    const first = queue.flush();
    await tick();
    state.resolve[0]!({ status: "conflict", theirs: "theirs", copy: "talk (conflict).deck" });
    await first;
    expect(queue.unsaved).toBe(false);
    // Saving is paused, so this is only in the editor.
    state.text = "three";
    await queue.flush();
    expect(queue.unsaved).toBe(true);
  });
});
