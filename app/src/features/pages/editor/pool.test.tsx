// The page editors are used again for one page after another. What is typed
// in a page reaches that page alone, however quickly the pages change; a page
// that comes back has its undo, but never over a text somebody else changed;
// and a page in a used editor is drawn and written as in a new one.

import { act, cleanup, render } from "@testing-library/react";
import { undo, undoDepth } from "@milkdown/kit/prose/history";
import { EditorView } from "@milkdown/kit/prose/view";
import { Activity } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { markdownFixtures } from "../../../test/fixtures";
import { splitFrontmatter } from "../markdown/frontmatter";
import { createKastenCrepe, openIn, viewOf } from "./crepe";
import { PageEditor, type PageEditorHandle } from "./PageEditor";
import { editorReady, giveBack, takeEditor, type PooledEditor } from "./pool";
import { openNote } from "./session";

/** The view under the page on screen. */
function shown(): EditorView {
  const dom = document.querySelector(".kasten-page-editor .ProseMirror") as (HTMLElement & { pmViewDesc?: unknown }) | null;
  const view = dom && views.find((one) => one.dom === dom);
  if (!view) throw new Error("no page is shown");
  return view;
}
/** Every view that was handed out, found through the handle's own undo. */
const views: EditorView[] = [];
vi.mock("./page-handle", async (original) => {
  const real = await original<typeof import("./page-handle")>();
  return { ...real, handleFor: (view: EditorView, ways: Parameters<typeof real.handleFor>[1]) => (views.push(view), real.handleFor(view, ways)) };
});

const type = (text: string) => shown().dispatch(shown().state.tr.insertText(text, 1));

/** Pages as a pane shows them: one after the other, each keeping what its editor hands on. */
function pane(files: Record<string, string>) {
  const wrote: Record<string, string[]> = {};
  let handle: PageEditorHandle | null = null;
  const page = (key: string, mode: "visible" | "hidden" = "visible") => (
    <Activity mode={mode}>
      <PageEditor key={key} pageKey={key} body={files[key]!} onChange={(body) => ((wrote[key] ??= []).push(body), (files[key] = body))} onReady={(now) => (handle = now)} />
    </Activity>
  );
  const view = render(page(Object.keys(files)[0]!));
  return { wrote, files, handle: () => handle!, show: (key: string, mode?: "visible" | "hidden") => act(async () => view.rerender(page(key, mode))) };
}

beforeAll(async () => {
  await editorReady();
  const one = takeEditor()!;
  await editorReady();
  giveBack(one);
});

afterEach(cleanup);

describe("page editors used again", () => {
  it("asks nothing of the window for an editor that is only kept ready", async () => {
    const crepe = await createKastenCrepe(document.createElement("div"), {}, true);
    // Where an editor is, or else the window's own page: gone by then when the window was closed meanwhile.
    const asked = vi.spyOn(EditorView.prototype, "root", "get");
    await new Promise((done) => setTimeout(done, 60));
    expect(asked).not.toHaveBeenCalled();
    asked.mockRestore();
    await crepe.destroy();
  });

  it("gives what is typed to the page it was typed in, however quickly the pages change", async () => {
    const { wrote, files, show } = pane({ a: "Page a\n", b: "Page b\n", c: "Page c\n" });
    for (let round = 0; round < 8; round++) {
      for (const key of ["a", "b", "c"]) {
        await show(key);
        type(`${key}${round} `);
      }
    }
    await show("a");
    await act(() => new Promise((done) => setTimeout(done, 300)));
    for (const [key, bodies] of Object.entries(wrote)) for (const body of bodies) expect(body).toMatch(new RegExp(`^(${key}\\d )+Page ${key}\\n$`));
    expect(files.b).toBe("b7 b6 b5 b4 b3 b2 b1 b0 Page b\n");
  });

  it("gives a page that comes back its undo, byte for byte", async () => {
    const { files, show } = pane({ a: "* one\n* two\n\nLast\n====\n", b: "Page b\n" });
    const before = files.a;
    shown().dispatch(shown().state.tr.insertText("typed ", 3));
    await show("b");
    expect(files.a).toContain("typed one");
    expect(undoDepth(shown().state)).toBe(0);
    await show("a");
    expect(undoDepth(shown().state)).toBe(1);
    undo(shown().state, shown().dispatch);
    await show("b");
    expect(files.a).toBe(before);
  });

  it("starts clean when the text was changed by somebody else meanwhile", async () => {
    const { files, show } = pane({ a: "Page a\n", b: "Page b\n" });
    type("mine ");
    await show("b");
    files.a = "mine Page a, and theirs\n";
    await show("a");
    expect(undoDepth(shown().state)).toBe(0);
    expect(undo(shown().state, shown().dispatch)).toBe(false);
    expect(shown().state.doc.textContent).toBe("mine Page a, and theirs");
  });

  it("undoes only what was typed here when somebody else changed the open page too, also after it was left", async () => {
    const { files, show, handle } = pane({ a: "One\n\nTwo\n", b: "Page b\n" });
    type("mine ");
    await act(async () => handle().flush());
    expect(handle().show("mine One\n\nTwo, and theirs\n")).toBe(true);
    files.a = "mine One\n\nTwo, and theirs\n";
    await show("b");
    await show("a");
    expect(undoDepth(shown().state)).toBe(1);
    undo(shown().state, shown().dispatch);
    await show("b");
    expect(files.a).toBe("One\n\nTwo, and theirs\n");
  });

  it("keeps the editor of a tab that is only hidden, with its undo", async () => {
    const { show } = pane({ a: "Page a\n" });
    type("typed ");
    const was = shown();
    await show("a", "hidden");
    await show("a", "visible");
    expect(shown()).toBe(was);
    expect(undoDepth(was.state)).toBe(1);
  });

  it("shows two pages at once in two editors", async () => {
    const heard: string[] = [];
    render(
      <>
        <PageEditor body={"Same\n"} pageKey="s" onChange={(body) => heard.push(`1:${body}`)} />
        <PageEditor body={"Same\n"} pageKey="s" onChange={(body) => heard.push(`2:${body}`)} />
      </>,
    );
    await vi.waitFor(() => expect(document.querySelectorAll(".kasten-page-editor .ProseMirror")).toHaveLength(2));
    type("one ");
    cleanup();
    expect(heard).toEqual(["1:one Same\n"]);
  });

  it("leaves nothing of a page to what was still running for it", async () => {
    const { wrote, show } = pane({ a: "Page a\n", b: "Page b\n" });
    const late = shown();
    await show("b");
    await act(() => new Promise((done) => setTimeout(done, 0)));
    expect(late.isDestroyed).toBe(true);
    expect(shown()).not.toBe(late);
    expect(wrote.b).toBeUndefined();
  });
});

describe("a used editor and a new one", () => {
  /** What is on screen, without the ids that count up. */
  const drawn = ({ dom }: EditorView) => dom.innerHTML.replace(/(id|for|aria-[a-z]+)="[^"]*\d+[^"]*"/g, "");
  function open(editor: PooledEditor, body: string) {
    document.body.append(editor.host);
    openIn(editor.crepe);
    const note = openNote(editor.crepe, body, { key: undefined });
    const seen = { html: drawn(viewOf(editor.crepe)), doc: viewOf(editor.crepe).state.doc.toJSON() as unknown, body: note.save() };
    editor.host.remove();
    return seen;
  }

  it("draw and write every kind of block the same", async () => {
    await editorReady();
    const used = takeEditor()!;
    for (const { name, text } of markdownFixtures()) {
      const { body } = splitFrontmatter(text);
      const host = document.createElement("div");
      host.className = "kasten-page-host";
      document.body.append(host);
      const fresh = await createKastenCrepe(host);
      const note = openNote(fresh, body);
      const expected = { html: drawn(viewOf(fresh)), doc: viewOf(fresh).state.doc.toJSON() as unknown, body: note.save() };
      await fresh.destroy();
      host.remove();
      expect(open(used, body), name).toEqual(expected);
    }
    giveBack(used);
  });
});

describe("the place of a page that is opened", () => {
  /** An engine that does not hold what is seen while something changes above it does not know the style of that name (Safari's). */
  function withoutHolding(): () => void {
    let owner: object = document.body.style;
    while (!Object.hasOwn(owner, "overflowAnchor")) owner = Object.getPrototypeOf(owner) as object;
    const known = Object.getOwnPropertyDescriptor(owner, "overflowAnchor")!;
    Reflect.deleteProperty(owner, "overflowAnchor");
    return () => void Object.defineProperty(owner, "overflowAnchor", known);
  }

  it("is its top, though its first paragraph, which was the empty line of the editor, stands further down", async () => {
    const putBack = withoutHolding();
    await editorReady();
    const editor = takeEditor()!;
    document.body.append(editor.host);
    const view = openIn(editor.crepe);
    const empty = view.dom.firstElementChild!;
    // Every block is a line of 20 pixels, and the pointer is over the empty one.
    const box = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const at = [...view.dom.children].indexOf(this);
      return new DOMRect(0, 10 + Math.max(0, at) * 20, 100, at < 0 ? 400 : 20);
    });
    const over = Object.assign(document, { elementFromPoint: () => empty });
    try {
      openNote(editor.crepe, "## One\n\n- Two\n\nThree\n", { key: undefined });
      expect(view.dom.children[2]).toBe(empty);
      expect(editor.host.scrollTop).toBe(0);
      // While it is open, the library holds what is seen as before.
      expect(view.dom.style.overflowAnchor).toBeUndefined();
    } finally {
      putBack();
      box.mockRestore();
      Reflect.deleteProperty(over, "elementFromPoint");
      editor.host.remove();
      giveBack(editor);
    }
  });
});
