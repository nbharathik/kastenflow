// Alt+Enter at a link: a page link and a web link are followed as a click on them is, and elsewhere the key does nothing.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { LinkProvider } from "../links";
import { linkProviderCtx } from "../links";
import { linkAt, openLink } from "./open-link";

const editor = useTestEditor();
const open = vi.fn();
const links = { pages: () => [{ title: "Packing", path: "library/packing.md", icon: null }], open } as unknown as LinkProvider;
const put = (at: number) => editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, at)));
const go = (beside = false) => openLink(beside)(editor.view.state, editor.view.dispatch, editor.view);

afterEach(() => open.mockClear());

describe("the link at the cursor", () => {
  it("is the page link before, after or picked, opened here or to the right", () => {
    editor.ctx.set(linkProviderCtx.key, links);
    editor.open("See [[Packing]] now\n");
    put(1);
    expect(go()).toBe(false);
    for (const at of [5, 6]) {
      put(at);
      expect(go()).toBe(true);
      expect(open).toHaveBeenLastCalledWith("library/packing.md", "here");
    }
    editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, 5)));
    go(true);
    expect(open).toHaveBeenLastCalledWith("library/packing.md", "right");
  });

  it("opens with Enter once the arrows have picked it, and the line stays whole", () => {
    editor.ctx.set(linkProviderCtx.key, links);
    editor.open("See [[Packing]] now\n");
    editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, 5)));
    editor.press("Enter");
    expect(open).toHaveBeenLastCalledWith("library/packing.md", "here");
    expect(editor.save()).toBe("See [[Packing]] now\n");
  });

  it("is the web link the cursor is in, followed as a click with Ctrl on it", () => {
    editor.open("See [the site](https://example.com/a) now\n");
    const clicked: [string | null, boolean][] = [];
    const heard = (event: MouseEvent) => {
      event.preventDefault();
      clicked.push([(event.target as Element).closest("a")?.getAttribute("href") ?? null, event.ctrlKey]);
    };
    document.addEventListener("click", heard);
    for (const at of [5, 8, 12, 13]) {
      put(at);
      expect(go()).toBe(true);
    }
    document.removeEventListener("click", heard);
    expect(clicked).toEqual(Array(4).fill(["https://example.com/a", true]));
    put(2);
    expect(linkAt(editor.view.state)).toBeNull();
  });

  it("keeps its address on the screen when it leads to a place in the vault, and only then", () => {
    const shown = () => editor.view.dom.querySelector("a")?.getAttribute("href");
    editor.open("From [the paper](kasten:pdf/sources/a.pdf?page=2&highlight=h1)\n");
    expect(shown()).toBe("kasten:pdf/sources/a.pdf?page=2&highlight=h1");
    for (const other of ["javascript:alert(1)", "kasten:settings/ai", "file:///etc/hosts"]) {
      editor.open(`From [the paper](${other})\n`);
      expect(shown()).toBe("");
    }
  });
});
