// What is run when an animation is changed: a program nobody here has seen is not, and code and picture are kept as one change.
import { readAnimation, stillOf, writeAnimation } from "@kasten-slides/animation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnimationDoc } from "../../lib/vault/animation-types";
import type { VaultClient } from "../../lib/vault/types";
import { saveChange } from "./draw";

vi.mock("./setup", () => ({}));
vi.mock("@kasten-slides/animation", async (load) => ({
  ...(await load<object>()),
  stillOf: vi.fn(async () => ({ still: "<circle/>", settings: { still: { of: "x", step: 0, time: 1 }, steps: [] } })),
}));

const text = writeAnimation({ settings: { title: "One", inputs: [{ name: "n", kind: "number", value: "1" }] }, code: "circle();" });
const doc: AnimationDoc = { path: "assets/one.animation.svg", hash: "h", codeHash: "c", text };
const rig = (known: boolean) => {
  const editAnimation = vi.fn(async () => doc);
  return { editAnimation, client: { editAnimation, animation: async () => doc, animationKnown: async () => known } as unknown as VaultClient };
};

beforeEach(() => vi.mocked(stillOf).mockClear());

describe("changing an animation", () => {
  it("keeps new code and its picture as one change", async () => {
    const { client, editAnimation } = rig(false);
    await saveChange(client, doc, { code: "circle({ r: 9 });" });
    expect(editAnimation).toHaveBeenCalledOnce();
    expect(editAnimation).toHaveBeenCalledWith(doc.path, expect.objectContaining({ code: "circle({ r: 9 });", still: "<circle/>" }), "h");
  });

  it("does not run a program nobody here has seen when a number beside it changes", async () => {
    const { client, editAnimation } = rig(false);
    await saveChange(client, doc, { settings: { inputs: [{ name: "n", kind: "number", value: "2" }] } });
    expect(stillOf).not.toHaveBeenCalled();
    expect(editAnimation).toHaveBeenCalledOnce();
  });

  it("draws nothing for a new title", async () => {
    const { client } = rig(true);
    await saveChange(client, doc, { settings: { title: "Two" } });
    expect(stillOf).not.toHaveBeenCalled();
    expect(readAnimation(doc.text).settings.title).toBe("One");
  });
});
