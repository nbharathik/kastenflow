// A picture from the web: a card until a person asks for it, then a file the
// page links to, in one step that undo takes back.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { NodeSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../../../workspace/store";
import { createKastenCrepe } from "../crepe";
import { holdPage } from "../held-page";
import { editorReady, takeEditor } from "../pool";
import { openNote, type OpenNote } from "../session";
import { siteOf, webAddress } from "./address";

let crepe: Crepe | undefined;
let root: HTMLElement;
afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
});

const view = () => crepe!.editor.ctx.get(editorViewCtx);
const button = (name: string) => [...root.querySelectorAll<HTMLButtonElement>(".kasten-web-picture button")].filter((b) => !b.hidden && b.textContent === name);
const settle = () => new Promise((done) => setTimeout(done));

async function open(body: string, keepWeb = vi.fn(async (address: string) => `../assets/${address.split("/").pop()}`)): Promise<{ note: OpenNote; keepWeb: typeof keepWeb }> {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root, { files: { save: () => Promise.reject(new Error("none")), url: (src) => src, keepWeb } });
  const note = openNote(crepe, body);
  await settle();
  return { note, keepWeb };
}

const ONE = '![A chart of results](https://www.example.org/a.png "Figure 1")\n';

describe("a picture from the web", () => {
  it("is a card that loads nothing, and leaves the text as it is", async () => {
    const { note, keepWeb } = await open(ONE);
    expect(root.querySelector(".kasten-web-picture")!.textContent).toContain("A chart of results");
    expect(root.querySelector(".kasten-web-picture-site")!.textContent).toBe("example.org · Figure 1");
    expect(root.querySelector("img")).toBeNull();
    expect(keepWeb).not.toHaveBeenCalled();
    expect(note.save()).toBe(ONE);
  });

  it("is kept with its description and caption, and one undo gives its address back", async () => {
    const { note } = await open(ONE);
    button("Keep this picture")[0]!.click();
    await settle();
    expect(note.save()).toBe('![A chart of results](../assets/a.png "Figure 1")\n');
    expect(root.querySelector(".kasten-web-picture")).toBeNull();
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(ONE);
    await settle();
    expect(button("Keep this picture")).toHaveLength(1);
  });

  it("stays a card when it cannot be had, and the notice tries again", async () => {
    let fail = true;
    const keepWeb = vi.fn(async (_address: string) => {
      if (fail) throw new Error("The site did not answer");
      return "../assets/a.png";
    });
    const toast = vi.spyOn(useWorkspace.getState(), "toast");
    const { note } = await open(ONE, keepWeb);
    button("Keep this picture")[0]!.click();
    await settle();
    expect(note.save()).toBe(ONE);
    const [text, notice] = toast.mock.calls.at(-1)! as [string, { again: () => Promise<void> }];
    expect(text).toBe("Could not keep the picture: The site did not answer");
    fail = false;
    await notice.again();
    expect(note.save()).toContain("../assets/a.png");
    toast.mockRestore();
  });

  it("offers all of the page's, kept in one step", async () => {
    const body = "![One](https://a.org/1.png)\n\nWords ![small](https://b.org/2.png) here\n\n![Three](https://c.org/3.png)\n";
    const { note, keepWeb } = await open(body);
    button("Keep all 3")[0]!.click();
    await settle();
    expect(keepWeb).toHaveBeenCalledTimes(3);
    expect(note.save()).toBe("![One](../assets/1.png)\n\nWords ![small](../assets/2.png) here\n\n![Three](../assets/3.png)\n");
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(body);
  });

  it("is kept at once when its address is put into an empty picture, not when the text around brings it", async () => {
    const { note, keepWeb } = await open("![]()\n");
    const input = root.querySelector<HTMLInputElement>(".link-input-area")!;
    input.value = "https://a.org/1.png";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await settle();
    expect(keepWeb).toHaveBeenCalledWith("https://a.org/1.png");
    expect(note.save()).toBe("![](../assets/1.png)\n");
    openNote(crepe!, "![]()\n");
    openNote(crepe!, "![](https://a.org/2.png)\n");
    await settle();
    expect(keepWeb).toHaveBeenCalledTimes(1);
  });

  it("gives the keyboard its buttons with Enter, and the text back with Escape", async () => {
    await open(ONE);
    view().focus();
    view().dispatch(view().state.tr.setSelection(NodeSelection.create(view().state.doc, 0)));
    view().dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(button("Keep this picture")[0]);
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(view().dom);
  });

  it("knows a web address and its site", () => {
    expect(webAddress("//cdn.example.org/a.png")).toBe("https://cdn.example.org/a.png");
    for (const own of ["", "../assets/a.png", "data:image/png;base64,AA", "https://", "file:///a.png"]) expect(webAddress(own)).toBeNull();
    expect(siteOf("https://www.example.org/a")).toBe("example.org");
  });
});

describe("an editor that goes from one page to the next", () => {
  it("never writes a picture asked for in the page before into the next, which keeps its own", async () => {
    root = document.createElement("div");
    document.body.append(root);
    await editorReady();
    const editor = takeEditor()!;
    root.append(editor.host);
    const hold = (body: string, keepWeb: (address: string) => Promise<string>) => {
      const onChange = vi.fn();
      const files = { save: () => Promise.reject(new Error("none")), url: (src: string) => src, keepWeb };
      return { onChange, page: holdPage(editor, body, { onChange, onSaveFailed: vi.fn(), openFind: vi.fn(), onArriving: vi.fn(), pageKey: undefined, options: { files } }) };
    };
    let arrive = (_link: string) => {};
    const first = hold(ONE, () => new Promise((done) => (arrive = done)));
    await settle();
    button("Keep this picture")[0]!.click();
    first.page.leave(undefined);

    root.append(editor.host);
    const next = hold(ONE, async () => "../../assets/next.png");
    await settle();
    expect(button("Keep this picture")).toHaveLength(1);
    arrive("../assets/first.png");
    await settle();
    next.page.flush();
    expect(first.onChange).not.toHaveBeenCalled();
    expect(next.onChange).not.toHaveBeenCalled();

    button("Keep this picture")[0]!.click();
    await settle();
    next.page.flush();
    expect(next.onChange).toHaveBeenLastCalledWith('![A chart of results](../../assets/next.png "Figure 1")\n');
    next.page.leave(undefined);
  });
});
