import { GALLERY } from "@kasten-slides/animation/gallery";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { animationOf, isAnimation } from "../../animation/use.ts";
import { mountGallery } from "../gallery/test-kit.tsx";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { animationsOfPage } from "./gallery/tiles.ts";
import { insertAnimation, keepAnimation } from "./insert.ts";

afterEach(cleanup);

const textOf = (id: string): string => GALLERY.find((item) => item.id === id)?.text ?? "";

async function deckOn(layout: string) {
  const { engine } = await mountGallery({ layout });
  const host = new MemoryHost();
  return { host, session: new EditorSession(engine, host) };
}

describe("an animation put on a slide", () => {
  it("keeps its proportions, its words and its clicks, in one step of undo", async () => {
    const { host, session } = await deckOn("blank");
    const path = await keepAnimation(host.animations!, textOf("sorting"));
    const before = session.slide.elements.length;
    await insertAnimation(session, path);
    const made = session.slide.elements.at(-1)!;
    if (!isAnimation(made)) throw new Error("not an animation");
    const box = session.elements.boxOf(made)!;
    expect(box.w / box.h).toBeCloseTo(16 / 9, 1);
    expect(made.alt).toBeTruthy();
    const { steps, loop } = animationOf(made);
    expect(steps.length).toBeGreaterThan(1);
    expect(loop).toBeNull();
    expect(session.slide.steps).toBe(steps.length - 1);
    session.undo();
    expect(session.slide.elements).toHaveLength(before);
    expect(session.slide.steps ?? 0).toBe(0);
  });

  it("stands whole in an empty picture slot", async () => {
    const { host, session } = await deckOn("blank");
    session.core.apply("add_elements", { slide: session.state.slideId, elements: [{ type: "image", id: "slot", src: "", placeholder: "picture", x: 100, y: 100, w: 300, h: 300 } as never] });
    session.select(["slot"]);
    await insertAnimation(session, await keepAnimation(host.animations!, textOf("pendulum")));
    const made = session.slide.elements.find((element) => element.id === "slot");
    expect(made).toMatchObject({ type: "image", w: 300, h: 169, src: expect.stringContaining("pendulum") });
    expect((made as { crop?: unknown }).crop ?? null).toBeNull();
  });

  it("is kept once when the same one is used again", async () => {
    const host = new MemoryHost();
    const first = await keepAnimation(host.animations!, textOf("pendulum"));
    expect(await keepAnimation(host.animations!, textOf("pendulum"))).toBe(first);
    expect(await host.animations!.list!()).toHaveLength(1);
  });
});

it("finds the animations a page shows", () => {
  const page = "![A swing|300](../../assets/pendulum.animation.svg)\n![x](photo.png) ![](<assets/my one.animation.svg>) ![again](assets/pendulum.animation.svg)\n[link](assets/other.animation.svg)";
  expect(animationsOfPage(page)).toEqual([
    { path: "assets/pendulum.animation.svg", alt: "A swing" },
    { path: "assets/my one.animation.svg", alt: "" },
  ]);
});
