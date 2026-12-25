// Pictures on the web: a box in their place and never the picture by itself;
// shown or kept only when asked; kept ones change nothing but the address.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { embedContent } from "../blocks/embed-view";
import { createKastenCrepe } from "../crepe";
import type { WebPictures } from "../files";
import { holdPage } from "../held-page";
import { editorReady, takeEditor } from "../pool";
import { openNote, type OpenNote } from "../session";
import { siteOf, webAddress } from "./address";

let crepe: Crepe;
let root: HTMLElement;
let note: OpenNote;
let gone: Set<string>;
let offered: { text: string; label: string; run: () => void } | null;
const told: string[] = [];
const kept: string[] = [];
const revoked: string[] = [];

const web = {
  fetch: vi.fn<WebPictures["fetch"]>(async (address) => {
    if (gone.has(address)) throw new Error(`The picture is no longer on ${siteOf(address)}`);
    return new File([address], address.split("/").pop()!, { type: "image/png" });
  }),
  keep: vi.fn<WebPictures["keep"]>(async (file) => (kept.push(file.name), `assets/${file.name}`)),
  link: (path) => `../${path}`,
  tell: (text) => void told.push(text),
  offer: (text, label, run) => ((offered = { text, label, run }), () => void (offered = null)),
} satisfies WebPictures;

const real = { make: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeAll(() => {
  vi.stubGlobal("ClipboardEvent", class extends Event {});
  let n = 0;
  URL.createObjectURL = () => `blob:${++n}`;
  URL.revokeObjectURL = (url) => void revoked.push(url);
});
afterAll(() => {
  vi.unstubAllGlobals();
  Object.assign(URL, { createObjectURL: real.make, revokeObjectURL: real.revoke });
});
beforeEach(async () => {
  gone = new Set();
  offered = null;
  for (const list of [told, kept, revoked]) list.length = 0;
  web.fetch.mockClear();
  web.keep.mockClear();
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root, { files: { save: () => Promise.reject(new Error("no")), url: (src) => src, web } });
});
afterEach(async () => {
  await crepe.destroy();
  root.remove();
});

const view = () => crepe.editor.ctx.get(editorViewCtx);
const open = (body: string) => void (note = openNote(crepe, body));
const boxes = () => [...root.querySelectorAll<HTMLElement>(".kasten-web-picture")];
const press = (label: string, at = 0) => [...boxes()[at]!.querySelectorAll("button")].find((b) => b.textContent === label)!.click();
const pictures = () => [...root.querySelectorAll("img")].map((img) => img.getAttribute("src"));
const settled = () => new Promise((done) => setTimeout(done, 20));

const THREE = '![A cat](https://www.example.com/a.png?s=1 "At home")\n\nText ![b](http://pics.example/b.png) here.\n\n![1.50](https://example.com/c.png)\n';

describe("a picture on the web", () => {
  it("is told from a file, data and the vault", () => {
    expect(webAddress(" HTTPS://example.com/a.png")).toBe("HTTPS://example.com/a.png");
    expect(webAddress("//example.com/a.png")).toBe("https://example.com/a.png");
    for (const other of ["../assets/a.png", "data:image/png;base64,AA", "blob:x", "", null]) expect(webAddress(other)).toBeNull();
    expect(siteOf("https://www.example.com/a?b")).toBe("example.com");
  });

  it("is a box that says what and where, and nothing is fetched", async () => {
    open(THREE);
    await settled();
    expect(boxes()).toHaveLength(3);
    expect(pictures()).toEqual([]);
    expect(web.fetch).not.toHaveBeenCalled();
    const [block, chip] = boxes();
    expect(block!.getAttribute("aria-label")).toBe("Picture from the web: A cat, example.com");
    expect([...block!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Show once", "Keep in my notes", "Keep all 3", "Open"]);
    // The caption is the person's own words: it is read too.
    expect(block!.querySelector(".kasten-web-picture-line")!.textContent).toBe("example.com · At home");
    expect(chip!.querySelector("button")!.getAttribute("aria-label")).toBe("Picture from the web: b, pics.example");
    expect(note.save()).toBe(THREE);
    // The vault's own pictures are drawn as before.
    open("![](../assets/x.png)\n");
    expect(boxes()).toHaveLength(0);
    expect(pictures()).toEqual(["../assets/x.png"]);
  });

  it("shows once without a change to the page, until another page is there", async () => {
    open(THREE);
    press("Show once");
    await vi.waitFor(() => expect(pictures()).toHaveLength(1));
    const [url] = pictures();
    expect(url).toMatch(/^blob:/);
    expect(web.keep).not.toHaveBeenCalled();
    expect(note.save()).toBe(THREE);
    open(THREE);
    await settled();
    expect(pictures()).toEqual([]);
    expect(revoked).toEqual([url]);
  });

  it("is reached with Enter once picked", () => {
    open(THREE);
    view().dispatch(view().state.tr.setSelection(NodeSelection.create(view().state.doc, 0)));
    view().dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(document.activeElement?.textContent).toBe("Show once");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(view().dom);
    expect(note.save()).toBe(THREE);
  });

  it("only offers a look inside another page, which is not written", async () => {
    open("Around\n");
    const dom = document.createElement("div");
    dom.append(embedContent(crepe.editor.ctx, { title: "Other", markdown: THREE, url: (src) => src }, "", view()));
    expect(dom.querySelectorAll("img")).toHaveLength(0);
    const first = dom.querySelector(".kasten-web-picture")!;
    expect([...first.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Show once", "Open"]);
    first.querySelector("button")!.click();
    await vi.waitFor(() => expect(first.querySelector("img")?.getAttribute("src")).toMatch(/^blob:/));
  });
});

describe("keeping web pictures", () => {
  it("changes the address alone, in one step back", async () => {
    open(THREE);
    press("Keep in my notes");
    await vi.waitFor(() => expect(note.save()).toBe(THREE.replace("https://www.example.com/a.png?s=1", "../assets/a.png?s=1")));
    expect(told).toEqual([]);
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(THREE);
  });

  it("keeps all of them, leaves those that fail, and sums up once", async () => {
    gone.add("http://pics.example/b.png");
    open(THREE);
    await settled();
    press("Keep all 3");
    await vi.waitFor(() => expect(told).toEqual(["Kept 2 pictures, 1 could not be loaded"]));
    const saved = '![A cat](../assets/a.png?s=1 "At home")\n\nText ![b](http://pics.example/b.png) here.\n\n![1.50](../assets/c.png)\n';
    expect(note.save()).toBe(saved);
    await settled();
    expect(boxes()).toHaveLength(1);
    expect(boxes()[0]!.textContent).toContain("no longer on pics.example");
    undo(view().state, view().dispatch);
    expect(note.save()).toBe(THREE);
    // What was written reads as the same page again.
    open(saved);
    expect(note.save()).toBe(saved);
  });

  it("leaves the page untouched when the picture cannot be had", async () => {
    gone.add("https://www.example.com/a.png?s=1");
    open(THREE);
    press("Keep in my notes");
    await vi.waitFor(() => expect(boxes()[0]!.textContent).toContain("no longer on example.com"));
    expect(note.save()).toBe(THREE);
    expect(kept).toEqual([]);
    // The site answers again: the same button tries once more.
    gone.clear();
    press("Keep in my notes");
    await vi.waitFor(() => expect(note.save()).toContain("../assets/a.png"));
  });

  it("writes into no other page when this one goes meanwhile", async () => {
    let give = () => {};
    const wait = new Promise<void>((done) => (give = done));
    web.fetch.mockImplementationOnce(async () => (await wait, new File(["x"], "late.png")));
    open(THREE);
    press("Keep in my notes");
    open(THREE);
    give();
    await vi.waitFor(() => expect(told).toHaveLength(1));
    expect(told[0]).toMatch(/closed before its picture was kept/);
    expect(kept).toEqual([]);
    expect(note.save()).toBe(THREE);
  });
});

describe("an address put into an empty picture", () => {
  it("is kept at once, not when the text around brings it", async () => {
    open("![]()\n");
    const input = root.querySelector<HTMLInputElement>(".link-input-area")!;
    input.value = "https://example.com/a.png";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(note.save()).toBe("![](../assets/a.png)\n"));
    open("![]()\n");
    open("![](https://example.com/b.png)\n");
    await settled();
    expect(web.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("an editor that goes from one page to the next", () => {
  it("never writes a picture asked for in the page before into the next, which keeps its own", async () => {
    await editorReady();
    const editor = takeEditor()!;
    const hold = (keep: WebPictures["keep"]) => {
      root.append(editor.host);
      const onChange = vi.fn();
      const files = { save: () => Promise.reject(new Error("no")), url: (src: string) => src, web: { ...web, keep } };
      const page = holdPage(editor, "![A](https://example.com/a.png)\n", { onChange, onSaveFailed: vi.fn(), openFind: vi.fn(), onArriving: vi.fn(), pageKey: undefined, options: { files } });
      return { onChange, page };
    };
    let arrive = (_path: string) => {};
    const first = hold(() => new Promise((done) => (arrive = done)));
    await settled();
    press("Keep in my notes");
    await settled();
    first.page.leave(undefined);

    const next = hold(async () => "assets/next.png");
    await settled();
    expect(boxes()).toHaveLength(1);
    arrive("assets/first.png");
    await settled();
    next.page.flush();
    expect(first.onChange).not.toHaveBeenCalled();
    expect(next.onChange).not.toHaveBeenCalled();
    press("Keep in my notes");
    await settled();
    next.page.flush();
    expect(next.onChange).toHaveBeenLastCalledWith("![A](../assets/next.png)\n");
    next.page.leave(undefined);
  });
});

describe("pasted web pictures", () => {
  function paste(html: string) {
    view().dispatch(view().state.tr.setSelection(TextSelection.atEnd(view().state.doc)));
    view().dom.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => (type === "text/html" ? html : type === "text/plain" ? "x" : "") } }));
  }
  const img = (name: string) => `<p>Words</p><p><img src="https://example.com/${name}.png"></p>`;

  it("are offered in one line, and kept when taken up", async () => {
    open("Notes\n\n![](https://example.com/old.png)\n\nEnd\n");
    paste(img("one") + img("two"));
    expect(offered).toMatchObject({ text: "This has 2 pictures from the web", label: "Keep them" });
    expect(web.fetch).not.toHaveBeenCalled();
    offered!.run();
    await vi.waitFor(() => expect(told).toEqual(["Kept 2 pictures"]));
    expect(note.save()).toContain("https://example.com/old.png");
    expect(note.save()).toContain("../assets/two.png");
  });

  it("are offered after a large paste has landed, and no longer once writing goes on", async () => {
    open("Notes\n");
    paste(img("one") + "<p>Some words of an article.</p>".repeat(1200) + img("two"));
    await vi.waitFor(() => expect(offered?.text).toBe("This has 2 pictures from the web"), { timeout: 10_000 });
    view().dispatch(view().state.tr.insertText("a"));
    expect(offered).toBeNull();
  });
});
