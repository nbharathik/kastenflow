import { readAnimation } from "@kasten-slides/animation/file";
import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { copyAnimation, linkTo, trashAnimation } from "./actions";

let vault: MemoryVault;
const toasts = () => useWorkspace.getState().toasts;
const undo = () => toasts().at(-1)!.action!.run();

beforeEach(async () => {
  vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\n![Ball](/assets/ball.animation.svg)\n" });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await vault.createAnimation({ settings: { title: "Ball" }, code: "circle();", still: "<g/>" });
});

describe("an animation in the list", () => {
  it("goes to the trash, says who still names it, and comes back with Undo", async () => {
    const before = await vault.animation("assets/ball.animation.svg");
    const places = [{ path: "library/a.md", title: "A", kind: "page" as const }];
    expect(await trashAnimation(before.path, "Ball", places)).toBe(true);
    expect(await vault.animations()).toEqual([]);
    expect(toasts().at(-1)!.text).toBe("Moved “Ball” to the trash. It is still named in 1 page");
    await undo();
    expect((await vault.animation(before.path)).text).toBe(before.text);
    expect(toasts().at(-1)!.text).toBe("Restored “Ball”");
  });

  it("that cannot be trashed is said, and nothing is offered to undo", async () => {
    expect(await trashAnimation("assets/none.animation.svg", "None", [])).toBe(false);
    expect(toasts().at(-1)).toMatchObject({ failed: true });
  });

  it("is copied under a title of its own, and an unknown program stays unknown", async () => {
    const text = (await vault.animation("assets/ball.animation.svg")).text.replace("circle();", "square();");
    await vault.addAsset("other.animation.svg", new TextEncoder().encode(text.replaceAll("Ball", "Other")));
    const made = await vault.animation((await copyAnimation("assets/other.animation.svg", "Other"))!);
    expect(readAnimation(made.text)).toMatchObject({ code: "square();", settings: { title: "Other copy" } });
    expect(await vault.animationKnown(made.codeHash)).toBe(false);
    await undo();
    expect((await vault.animations()).map((one) => one.title)).toEqual(["Ball", "Other"]);
  });

  it("is linked from the vault's folder, so the link is right in any page", async () => {
    expect(linkTo("assets/a (1)/ball.animation.svg", "A [red] ball")).toBe("![A \\[red\\] ball](/assets/a%20%281%29/ball.animation.svg)");
    expect((await vault.assetUsage("assets/ball.animation.svg")).notes.map((note) => note.path)).toEqual(["library/a.md"]);
  });

  it("uses the files its inputs name", async () => {
    const { path } = await vault.createAnimation({ settings: { title: "Sales", inputs: [{ name: "sales", kind: "table", asset: "assets/sales.csv" }] }, code: "table(sales);" });
    expect((await vault.assetUsage("assets/sales.csv")).animations).toEqual([{ path, title: "Sales" }]);
  });
});
