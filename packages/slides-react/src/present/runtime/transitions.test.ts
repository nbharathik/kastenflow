import { afterEach, describe, expect, it, vi } from "vitest";

import { KINDS, framesOf, playTransition, specOf, transitionListener } from "./transitions.js";

afterEach(() => vi.unstubAllGlobals());

const slide = (attrs: Record<string, string> = {}): HTMLElement => {
  const section = document.createElement("section");
  for (const [k, v] of Object.entries(attrs)) section.setAttribute(k, v);
  section.animate = vi.fn(() => ({ addEventListener: vi.fn() })) as unknown as typeof section.animate;
  return section;
};

describe("how each kind moves", () => {
  it("pushes both slides along the same line, the new one in from the side it comes from", () => {
    const f = framesOf("push", "left", false, false);
    expect(f?.enter[0]).toEqual({ translate: "-100% 0%" });
    expect(f?.leave[1]).toEqual({ translate: "100% 0%", opacity: 1 });
  });

  it("slides in from the right as a push does", () => {
    expect(framesOf("slide", null, false, false)).toEqual(framesOf("push", "right", false, false));
  });

  it("fades the new slide in over the old one, which stays whole, so that nothing behind them shows", () => {
    for (const kind of ["fade", "dissolve"]) expect(framesOf(kind, null, false, false)).toMatchObject({ enter: [{ opacity: 0 }, { opacity: 1 }], leave: [{ opacity: 1 }, { opacity: 1 }], top: "enter" });
  });

  it("says the opacity of the slide that goes in every frame: reveal.js takes a slide that has passed out of sight", () => {
    for (const kind of KINDS) for (const less of [false, true]) for (const frame of framesOf(kind, "left", false, less)!.leave) expect(frame, kind).toHaveProperty("opacity");
  });

  it("turns the motion round going back", () => {
    expect(framesOf("push", "left", true, false)?.enter[0]).toEqual({ translate: "100% 0%" });
    expect(framesOf("cover", "up", true, false)?.enter[0]).toEqual({ translate: "0% 100%" });
  });

  it("covers with the new slide on top and uncovers with the old one", () => {
    expect(framesOf("cover", "right", false, false)?.top).toBe("enter");
    expect(framesOf("uncover", "right", false, false)?.top).toBe("leave");
    expect(framesOf("uncover", "right", false, false)?.leave[1]).toEqual({ translate: "100% 0%", opacity: 1 });
  });

  it("wipes the new slide in from a side with a clip path", () => {
    expect(framesOf("wipe", "right", false, false)?.enter[0]).toEqual({ clipPath: "inset(0 0 0 100%)" });
    expect(framesOf("wipe", "up", false, false)?.enter[0]).toEqual({ clipPath: "inset(0 0 100% 0)" });
  });

  it("moves only transform, opacity and clip-path", () => {
    const allowed = new Set(["translate", "scale", "transform", "opacity", "clipPath", "offset"]);
    for (const kind of KINDS) {
      const f = framesOf(kind, "right", false, false);
      expect(f, kind).not.toBeNull();
      for (const frame of [...(f?.enter ?? []), ...(f?.leave ?? [])]) for (const key of Object.keys(frame)) expect(allowed.has(key), `${kind}: ${key}`).toBe(true);
    }
  });

  it("is a cross-fade for a person who asked for less movement, and does not know other kinds", () => {
    for (const kind of KINDS) expect(framesOf(kind, "left", false, true)?.enter).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    for (const kind of ["none", "morph"]) for (const less of [false, true]) expect(framesOf(kind, "left", false, less)).toBeNull();
  });
});

describe("playing a transition", () => {
  it("animates both slides, holds the old one on view and raises the one on top", () => {
    const [to, from] = [slide(), slide()];
    const started = playTransition(to, from, { kind: "cover", direction: "right", seconds: 0.5 });
    expect(started).toHaveLength(2);
    expect(to.animate).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ visibility: "visible" })]), expect.objectContaining({ duration: 500 }));
    expect(to.style.zIndex).toBe("2");
    expect(from.style.zIndex).toBe("1");
  });

  it("plays nothing for no time, or for a plain cut", () => {
    const [to, from] = [slide(), slide()];
    expect(playTransition(to, from, { kind: "push", seconds: 0 })).toEqual([]);
    expect(playTransition(to, from, { kind: "none", seconds: 1 })).toEqual([]);
    expect(to.animate).not.toHaveBeenCalled();
  });

  it("is not stopped by a slide the browser will not animate", () => {
    const [to, from] = [slide(), slide()];
    (to.animate as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error("no");
    });
    expect(() => playTransition(to, from, { kind: "zoom", seconds: 1 })).not.toThrow();
    expect(from.animate).toHaveBeenCalled();
  });
});

describe("what a section says", () => {
  it("is a kind, a side and a time, for the kinds that are played here only", () => {
    expect(specOf(slide({ "data-ks-fx": "push", "data-ks-dir": "up", "data-ks-seconds": "0.7" }))).toEqual({ kind: "push", direction: "up", seconds: 0.7 });
    expect(specOf(slide({ "data-ks-fx": "fade" }))).toMatchObject({ kind: "fade" });
    expect(specOf(slide({ "data-ks-fx": "swirl" }))).toBeNull();
    expect(specOf(slide())).toBeNull();
  });

  it("plays when the person arrives, and turns round when they go back", () => {
    const listen = transitionListener();
    const [a, b] = [slide({ "data-ks-fx": "push", "data-ks-dir": "left", "data-ks-seconds": "0.5" }), slide({ "data-ks-fx": "push", "data-ks-dir": "left", "data-ks-seconds": "0.5" })];
    expect(listen({ indexh: 0, indexv: 0, currentSlide: a })).toEqual([]);
    listen({ indexh: 1, indexv: 0, currentSlide: b, previousSlide: a });
    expect(b.animate).toHaveBeenCalledWith([{ visibility: "visible", translate: "-100% 0%" }, { visibility: "visible", translate: "0% 0%" }], expect.anything());
    listen({ indexh: 0, indexv: 0, currentSlide: a, previousSlide: b });
    expect(a.animate).toHaveBeenCalledWith([{ visibility: "visible", translate: "100% 0%" }, { visibility: "visible", translate: "0% 0%" }], expect.anything());
  });

  const fx = (kind: string) => ({ "data-ks-fx": kind, "data-ks-seconds": "0.5" });

  it("leaves a morph to reveal.js, both ways, and fades when there is no slide to pair with", () => {
    const listen = transitionListener();
    const morph = (id: string) => slide({ ...fx("fade"), "data-auto-animate": "", "data-auto-animate-id": id });
    const [a, b, c] = [morph("one"), morph("one"), morph("two")];
    expect(listen({ indexh: 1, currentSlide: b, previousSlide: a })).toEqual([]);
    expect(listen({ indexh: 0, currentSlide: a, previousSlide: b })).toEqual([]);
    expect(listen({ indexh: 2, currentSlide: c, previousSlide: a })).toHaveLength(2);
  });

  it("plays nothing from slide to slide in the overview, where each has its place", () => {
    const deck = document.createElement("div");
    deck.className = "reveal overview";
    const [a, b] = [slide(fx("push")), slide(fx("push"))];
    deck.append(a, b);
    expect(transitionListener()({ indexh: 1, currentSlide: b, previousSlide: a })).toEqual([]);
  });

  it("is over at once when the person goes on while it plays", () => {
    const listen = transitionListener();
    const finish = vi.fn();
    const [a, b, c] = [slide(fx("uncover")), slide(fx("uncover")), slide(fx("push"))];
    for (const one of [a, b]) one.animate = vi.fn(() => ({ addEventListener: vi.fn(), finish })) as unknown as typeof one.animate;
    listen({ indexh: 1, currentSlide: b, previousSlide: a });
    expect([a.style.zIndex, b.style.zIndex, a.className]).toEqual(["2", "1", "ks-show-going"]);
    listen({ indexh: 2, currentSlide: c, previousSlide: b });
    expect(finish).toHaveBeenCalledTimes(2);
    expect([a.style.zIndex, a.className]).toEqual(["", ""]);
    expect([b.style.zIndex, c.style.zIndex]).toEqual(["1", "2"]);
  });

  it("moves between columns of backup slides by raising the columns, and holds the one that goes on view", () => {
    const [left, right] = [slide(), slide()];
    const [a, b] = [slide(fx("uncover")), slide(fx("uncover"))];
    left.append(a, slide());
    right.append(b, slide());
    const listen = transitionListener();
    expect(listen({ indexh: 1, indexv: 0, currentSlide: b, previousSlide: a })).toHaveLength(3);
    expect(left.animate).toHaveBeenCalledWith([{ visibility: "visible", opacity: 1 }, { visibility: "visible", opacity: 1 }], expect.anything());
    expect([left.style.zIndex, right.style.zIndex, a.style.zIndex]).toEqual(["2", "1", ""]);
    expect(right.animate).not.toHaveBeenCalled();
  });

  it("brings a backup slide up from under its slide, and sends it back down", () => {
    const listen = transitionListener();
    const column = slide();
    const [main, backup] = [slide(fx("slide")), slide(fx("slide"))];
    column.append(main, backup);
    listen({ indexh: 0, indexv: 0, currentSlide: main });
    listen({ indexh: 0, indexv: 1, currentSlide: backup, previousSlide: main });
    expect(backup.animate).toHaveBeenLastCalledWith([expect.objectContaining({ translate: "0% 100%" }), expect.anything()], expect.anything());
    expect(column.animate).not.toHaveBeenCalled();
    listen({ indexh: 0, indexv: 0, currentSlide: main, previousSlide: backup });
    expect(backup.animate).toHaveBeenLastCalledWith([expect.anything(), expect.objectContaining({ translate: "0% 100%" })], expect.anything());
  });
});
