// An animation on a line of its own: drawn alive by the window, with the Markdown of an ordinary picture.

import { undo } from "@milkdown/kit/prose/history";
import { NodeSelection } from "@milkdown/kit/prose/state";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { useAnimationDialog } from "../../../animations/open";
import type { AnimationMount, EmbeddedPage } from "../links";
import { blockMenuSections } from "../menus/block-menu";
import { startAnimation, textAround } from "../menus/animate";
import { animationPlace, insertAnimation } from "./animation-block";
import { embedContent } from "./embed-view";

const unmount = vi.fn();
const mount = vi.fn((host: HTMLElement, _path: string, _how?: AnimationMount) => {
  host.innerHTML = '<div class="ka" tabindex="0"><button>Play</button></div>';
  return unmount;
});
const late = vi.fn();
// Nothing is laid out here, so every block counts as near.
vi.stubGlobal("IntersectionObserver", undefined);

const editor = useTestEditor({
  links: { pages: () => [], open: () => {}, mountAnimation: mount },
  files: {
    save: () => Promise.reject(new Error("none")),
    url: (src) => `shown:${src}`,
    path: (src) => (/^https?:/.test(src) ? null : src.replace(/^(\.\.\/)+/, "")),
    link: (path) => `../${path}`,
    late,
  },
});

const SWING = '![A pendulum](../assets/pendulum.animation.svg "Swing it")\n';
const block = () => editor.view.dom.querySelector<HTMLElement>(".kasten-animation-block")!;
const how = () => mount.mock.lastCall![2]!;
const act = (label: string) => how().actions!.find((a) => a.label === label)!.onSelect();
const pick = (pos: number) => editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, pos)));

beforeEach(() => {
  editor.open("");
  vi.clearAllMocks();
});

describe("an animation in a page", () => {
  it("is drawn alive, with its still first, and the page's Markdown stays byte for byte", () => {
    const body = `Before.\n\n${SWING}\n![](../assets/a.animation.svg)\n\nAfter.\n`;
    editor.open(body);
    expect(mount.mock.calls.map(([, path]) => path)).toEqual(["assets/pendulum.animation.svg", "assets/a.animation.svg"]);
    expect(block().querySelector("img")!.getAttribute("src")).toBe("shown:../assets/pendulum.animation.svg");
    expect(editor.save()).toBe(body);
  });

  it("leaves every other picture to the editor, and an animation of the web is a card like any picture there", () => {
    const body = "![Photo](../assets/p.png)\n\n![](https://example.org/x.animation.svg)\n";
    editor.open(body);
    expect(mount).not.toHaveBeenCalled();
    expect(editor.view.dom.querySelectorAll(".milkdown-image-block")).toHaveLength(1);
    // One on the web is not loaded, as every picture there.
    expect(editor.view.dom.querySelectorAll(".kasten-web-picture")).toHaveLength(1);
    expect(editor.save()).toBe(body);
  });

  it("becomes alive when a picture's link changes to one, and lets go of it when it changes back", async () => {
    editor.open("![](../assets/p.png)\n");
    const src = (value: string) => editor.view.dispatch(editor.view.state.tr.setNodeAttribute(0, "src", value));
    src("../assets/a.animation.svg");
    expect(block()).toBeTruthy();
    src("../assets/p.png");
    await Promise.resolve();
    expect(unmount).toHaveBeenCalledTimes(1);
    expect(editor.view.dom.querySelector(".milkdown-image-block")).toBeTruthy();
  });

  it("writes its width and its caption as a picture does", () => {
    editor.open("![](../assets/a.animation.svg)\n");
    act("Smaller");
    expect(editor.save()).toBe("![0.75](../assets/a.animation.svg)\n");
    act("Larger");
    expect(editor.save()).toBe("![](../assets/a.animation.svg)\n");
    const caption = block().querySelector("input")!;
    caption.value = "Swing it";
    caption.dispatchEvent(new FocusEvent("blur"));
    expect(editor.save()).toBe('![](../assets/a.animation.svg "Swing it")\n');
    // Neither made it a new block.
    expect(mount).toHaveBeenCalledTimes(1);
  });

  it("is removed from its bar, and Undo brings it back", () => {
    editor.open(`Before.\n\n${SWING}`);
    how().onRemove!();
    expect(editor.save()).toBe("Before.\n");
    editor.run(undo);
    expect(editor.save()).toBe(`Before.\n\n${SWING}`);
  });

  it("is entered with Enter when picked, and Escape comes back; keys inside are not the page's", () => {
    editor.open(SWING);
    pick(0);
    expect(block().classList).toContain("selected");
    editor.press("Enter");
    const inside = block().querySelector<HTMLElement>(".ka")!;
    expect(document.activeElement).toBe(inside);
    inside.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    expect(editor.save()).toBe(SWING);
    inside.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(editor.view.state.selection).toBeInstanceOf(NodeSelection);
    expect(document.activeElement).toBe(editor.view.dom);
    editor.press("Delete");
    expect(editor.save().trim()).toBe("");
  });
});

describe("putting an animation into a page", () => {
  it("is one step to undo, under the written line, linked from the page", () => {
    editor.open("First.\n\nSecond.\n").caret("First.", true);
    editor.type(" More");
    insertAnimation(editor.view, "assets/a.animation.svg", "A wave");
    expect(editor.save()).toBe("First. More\n\n![A wave](../assets/a.animation.svg)\n\nSecond.\n");
    editor.run(undo);
    expect(editor.save()).toBe("First. More\n\nSecond.\n");
  });

  it("lands where it was asked for, though the page was edited meanwhile", () => {
    editor.open("First.\n\nSecond.\n").caret("First.", true);
    const insert = animationPlace(editor.view, editor.view.state.selection.from);
    editor.view.dispatch(editor.view.state.tr.insertText("Now ", 1));
    editor.caret("Second.", true);
    insert("assets/a.animation.svg", "A wave");
    expect(editor.save()).toBe("Now First.\n\n![A wave](../assets/a.animation.svg)\n\nSecond.\n");
  });

  it("goes under a table asked for from one of its cells", () => {
    editor.open("| a |\n| - |\n| b |\n").caret("b", true);
    insertAnimation(editor.view, "assets/a.animation.svg", "A wave");
    expect(editor.types().slice(0, 2)).toEqual(["table", "image-block"]);
  });

  it("asks with the heading and the text around, and only from the part of the page it stands in", () => {
    editor.open("Intro.\n\n## Waves\n\nThey move.\n\nThey add up.\n\n## Other\n\nNot this.\n").caret("They move.", true);
    expect(textAround(editor.doc, editor.view.state.selection.from)).toBe("Waves\n\nThey move.\n\nThey add up.");
    startAnimation(editor.view, "ask", editor.view.state.selection.from);
    expect(useAnimationDialog.getState().dialog).toMatchObject({ kind: "ask", context: "Waves\n\nThey move.\n\nThey add up." });
  });

  it("is offered for a block with words, and stands under it", () => {
    editor.open("They move.\n\nNext.\n");
    const item = blockMenuSections(editor.view, 0).flatMap((s) => s.items).find((i) => i.key === "animate")!;
    item.onPick!();
    const dialog = useAnimationDialog.getState().dialog!;
    expect(dialog).toMatchObject({ kind: "ask", context: "They move." });
    (dialog as { insert(path: string, title: string): void }).insert("assets/a.animation.svg", "A wave");
    expect(editor.save()).toBe("They move.\n\n![A wave](../assets/a.animation.svg)\n\nNext.\n");
  });
});

describe("an animation in an embedded page", () => {
  it("lives there too, by the path from its own page, and other pictures stay pictures", () => {
    const page: EmbeddedPage = { title: "P", markdown: `${SWING}\n![](p.png)\n`, url: (src) => `there:${src}`, fileOf: () => "assets/pendulum.animation.svg" };
    const alive: { unmount(): void }[] = [];
    const host = document.createElement("div");
    host.append(embedContent(editor.ctx, page, "", undefined, alive as never));
    expect(mount).toHaveBeenCalledTimes(1);
    expect(how().onRemove).toBeUndefined();
    expect(host.querySelector(".kasten-animation-caption")!.textContent).toBe("Swing it");
    expect([...host.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["there:../assets/pendulum.animation.svg", "there:p.png"]);
    expect(alive).toHaveLength(1);
  });
});
