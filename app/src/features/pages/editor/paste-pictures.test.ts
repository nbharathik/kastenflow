// Pictures inside copied text are kept as files, one after the other. The page
// is written when they are there, and still has them when one could not be kept.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createKastenCrepe } from "./crepe";
import type { FileProvider } from "./files";
import { picturesBusy, pictureFile } from "./paste-pictures";
import { openNote, type OpenNote } from "./session";

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => vi.unstubAllGlobals());
afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
});

const data = (letter: string, length = 8_000, type = "image/png") => `data:${type};base64,${letter.repeat(length)}`;
const view = () => crepe!.editor.ctx.get(editorViewCtx);

async function open(body: string, files: FileProvider, written = vi.fn<(body: string) => void>()): Promise<{ note: OpenNote; written: typeof written }> {
  root = document.createElement("div");
  document.body.append(root);
  let note: OpenNote | null = null;
  crepe = await createKastenCrepe(root, { files, onUpdate: () => note && written(note.save()) });
  note = openNote(crepe, body);
  view().dispatch(view().state.tr.setSelection(TextSelection.atEnd(view().state.doc)));
  return { note, written };
}
function paste(html: string) {
  view().dom.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => (type === "text/html" ? html : type === "text/plain" ? "x" : "") } }));
}

describe("pictures inside copied text", () => {
  it("become files the page links to, and the page is written once they are there", async () => {
    const names: string[] = [];
    let give = () => {};
    const wait = new Promise<void>((done) => (give = done));
    const files: FileProvider = { save: async (file) => (names.push(`${file.name} ${file.type} ${file.size}`), await wait, `../assets/${names.length}.png`), url: (src) => src };
    const { note, written } = await open("Notes\n", files);
    paste(`<p>One <img src="${data("A")}"> and</p><p><img src="${data("B")}"> again <img src="${data("A")}"></p><p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="> dot</p>`);
    // As it was pasted until its file is there: a page left now has all of it.
    expect(note.save()).toContain(data("B"));
    expect(picturesBusy(view())).toBe(true);
    await new Promise((done) => setTimeout(done, 300));
    expect(written).not.toHaveBeenCalled();
    give();
    await vi.waitFor(() => expect(picturesBusy(view())).toBe(false));
    // The same picture twice is one file, and a dot stays in the text.
    expect(names).toEqual(["image.png image/png 6000", "image.png image/png 6000"]);
    const saved = note.save();
    expect(saved).toBe("NotesOne ![](../assets/1.png) and\n\n![](../assets/2.png) again ![](../assets/1.png)\n\n![](data:image/gif;base64,R0lGODlhAQABAAAAACw=) dot\n");
    expect(written).toHaveBeenLastCalledWith(saved);
    undo(view().state, view().dispatch);
    expect(note.save()).toBe("Notes\n");
  });

  it("stay as they were pasted when they cannot be kept, or are of another kind", async () => {
    const files: FileProvider = { save: () => Promise.reject(new Error("The disk is full")), url: (src) => src };
    const { note, written } = await open("Notes\n", files);
    paste(`<p>One <img src="${data("A")}"> two <img src="${data("C", 8_000, "image/x-emf")}"></p>`);
    await vi.waitFor(() => expect(written).toHaveBeenCalled());
    expect(note.save()).toContain(data("A"));
    expect(note.save()).toContain(data("C", 8_000, "image/x-emf"));
  });

  it("are read whatever way they are written", async () => {
    const svg = pictureFile("data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns='x'/%3E")!;
    expect([svg.name, svg.type, await svg.text()]).toEqual(["image.svg", "image/svg+xml", "<svg xmlns='x'/>"]);
    expect(pictureFile("data:image/png;base64,***")).toBeNull();
    expect(pictureFile("data:text/html,hello")).toBeNull();
  });
});
