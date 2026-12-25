// A picture's caption is in the page before the page is left, and an empty
// picture takes what is pasted while it is picked.

import { NodeSelection } from "@milkdown/kit/prose/state";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { holdPage } from "../held-page";
import { editorReady, takeEditor } from "../pool";

let root: HTMLElement;
// jsdom has no ClipboardEvent, which the editor's upload step asks for.
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => void vi.unstubAllGlobals());
afterEach(() => root.remove());

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function open(body: string) {
  root = document.createElement("div");
  document.body.append(root);
  await editorReady();
  const editor = takeEditor()!;
  root.append(editor.host);
  const onChange = vi.fn();
  const files = { save: async () => "../assets/new.png", url: (src: string) => src };
  const page = holdPage(editor, body, { onChange, onSaveFailed: vi.fn(), openFind: vi.fn(), onArriving: vi.fn(), pageKey: undefined, options: { files } });
  await settle();
  return { page, onChange };
}

function paste(dom: HTMLElement, files: File[], text = ""): void {
  const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { files, getData: (type: string) => (type === "text/plain" ? text : "") } });
  dom.dispatchEvent(event);
}

describe("a picture's caption", () => {
  it("is kept when the page is left right after typing it", async () => {
    const { page, onChange } = await open('![](../assets/a.png "Old")\n');
    const field = root.querySelector<HTMLInputElement>(".caption-input")!;
    field.value = "Old and new";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    page.leave(undefined);
    expect(onChange).toHaveBeenLastCalledWith('![](../assets/a.png "Old and new")\n');
  });

  it("changes nothing when none was typed", async () => {
    const { page, onChange } = await open('![](../assets/a.png "Old")\n');
    page.leave(undefined);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("an empty picture that is picked", () => {
  const pick = ({ view }: { view: import("@milkdown/kit/prose/view").EditorView }) => view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));

  it("takes a pasted picture", async () => {
    const { page, onChange } = await open("![]()\n");
    pick(page);
    paste(page.view.dom, [new File(["x"], "a.png", { type: "image/png" })]);
    await settle();
    page.leave(undefined);
    expect(onChange).toHaveBeenLastCalledWith("![](../assets/new.png)\n");
  });

  it("takes the address of one", async () => {
    const { page, onChange } = await open("![]()\n");
    pick(page);
    paste(page.view.dom, [], "https://pictures.example/a.png");
    page.leave(undefined);
    expect(onChange).toHaveBeenLastCalledWith("![](https://pictures.example/a.png)\n");
  });
});
