// Links picked in a page become a view there: one Undo brings the page back
// byte for byte, words beside a link stay, a locked page is left alone, and the
// picked pages are never written to.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../test/editor";
import type { LinkProvider } from "../pages/editor/links";
import { historyOf } from "../pages/editor/page-history";
import { pickLines, type PickLine } from "../pages/editor/pick-links/lines";
import { pickedLines, tickOnly } from "../pages/editor/pick-links/plugin";
import { registerPage, setPageHistory } from "../workspace/page/open-page";
import type { PageSession } from "../workspace/page/page-session";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { noteAt } from "../workspace/tree";
import { newPageWith, putInOpenPage, putInOther } from "./put";
import type { PutPlaceValue } from "./put-place";

const titles = ["A", "B", "C", "D"];
const at = (title: string) => `library/${title}.md`;
const links: LinkProvider = { pages: () => [...titles, "Host"].map((title) => ({ title, path: at(title) })), open: vi.fn() };
const editor = useTestEditor({ links });

const file = (title: string, front = "") => `---\nid: id-${title}\ntitle: ${title}\n${front}---\nText of ${title}\n`;
const FILES = { ...Object.fromEntries(titles.map((title) => [at(title), file(title)])), [at("Host")]: file("Host"), [at("Shut")]: file("Shut", "locked: true\n") };
let vault: MemoryVault;

const notes = () => useWorkspace.getState().notes;
const rows = (names: readonly string[]) => names.map((name) => noteAt(notes(), at(name))!);
const last = () => useWorkspace.getState().toasts.at(-1)!;
const texts = async () => Object.fromEntries(await Promise.all(Object.keys(FILES).map(async (path) => [path, (await vault.read(path)).text])));

/** Opens `body` as the page at `path`, and ticks every link that can be picked. */
function open(body: string, path = at("Host")): PutPlaceValue {
  editor.open(body);
  tickOnly(editor.view, pickLines(editor.doc));
  return { view: editor.view, path, lines: () => pickedLines(editor.view.state), pageOf: (line: PickLine) => at(/^[^#|]+/.exec(line.value)![0]) };
}
const put = (place: PutPlaceValue, names: readonly string[] = titles, name = "") => putInOpenPage({ kind: "list", name, rows: rows(names), place });

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(FILES);
  useWorkspace.setState({ ...derive(initialLayout()), recent: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  const session = { path: at("Host"), unsaved: false, flush: async () => {}, adopt: () => true } as unknown as PageSession;
  const forget = registerPage(session, vi.fn(), vi.fn());
  setPageHistory(session, historyOf(editor.view));
  return forget;
});

describe("links picked in a page", () => {
  it("become a list in their place, and one Undo brings the page back byte for byte", async () => {
    const body = "Before\n\n[[A]]\n\n[[B#Part|bee]]\n\nBetween __words__\n\n[[C]]\n* after\n";
    const files = await texts();
    const place = open(body);
    expect(await put(place, ["A", "B"], "Reading")).toBe(true);
    expect(editor.save()).toBe('Before\n\n<!-- view list {"name":"Reading"} -->\n\n- [[A]]\n- [[B#Part|bee]]\n\n<!-- /view -->\n\nBetween __words__\n\n[[C]]\n* after\n');
    expect(last().text).toBe("Put 2 pages in a list");
    expect(pickedLines(editor.view.state).map((line) => line.value)).toEqual(["C"]);
    await undoLast();
    expect(editor.save()).toBe(body);
    expect(await texts()).toEqual(files);
  });

  it.each([
    ["columns", "<!-- columns 40/60 -->\n\n[[A]]\n\n<!-- column -->\n\n[[B]]\n\nStays\n\n<!-- /columns -->\n"],
    ["columns with nothing else in them", "<!-- columns 40/60 -->\n\n[[A]]\n\n<!-- column -->\n\n[[B]]\n\n<!-- /columns -->\n"],
    ["a toggle", "<details>\n<summary>More</summary>\n\n[[A]]\n\n[[B]]\n\n</details>\n\nEnd\n"],
    ["a list with other items", "* first\n* [[A]]\n* [[B]] some __words__\n* last\n"],
  ])("in %s make one view, lose nothing else, and go back", async (_where, body) => {
    expect(await put(open(body), ["A", "B"])).toBe(true);
    const saved = editor.save();
    expect(saved.match(/<!-- view list/g)).toHaveLength(1);
    expect(saved).toMatch(/- \[\[A\]\]\n>? ?- \[\[B\]\]/);
    for (const word of ["Stays", "More", "End", "first", "last", "words", "40/60"]) expect(saved.includes(word), word).toBe(body.includes(word));
    // What is saved reads back as the same page.
    editor.open(saved);
    expect(editor.save()).toBe(saved);
    editor.open(body);
    await put(open(body), ["A", "B"]);
    await undoLast();
    expect(editor.save()).toBe(body);
  });

  it("count a page picked twice once, and leave out the page itself", async () => {
    await put(open("[[A]]\n\n[[A]]\n\n[[Host]]\n\n[[B]]\n"), ["A", "Host", "B"]);
    expect(editor.save()).toBe("<!-- view list -->\n\n- [[A]]\n- [[B]]\n\n<!-- /view -->\n\n[[Host]]\n");
    expect(last().text).toBe("Put 2 pages in a list");
  });

  it("stay as they are on a locked page, which says why", async () => {
    const body = "[[A]]\n\n[[B]]\n";
    expect(await put(open(body, at("Shut")), ["A", "B"])).toBe(false);
    expect(editor.save()).toBe(body);
    expect(last()).toMatchObject({ failed: true, text: "This page is locked. Unlock it from its menu first." });
    expect(pickedLines(editor.view.state)).toHaveLength(2);
  });

  it("are not taken back by the notice once the page was changed after it", async () => {
    await put(open("[[A]]\n\nText\n"), ["A"]);
    editor.view.dispatch(editor.view.state.tr.insertText("New ", editor.doc.child(0).nodeSize + 1));
    const now = editor.save();
    await last().action!.run();
    expect(editor.save()).toBe(now);
  });
});

describe("pages picked elsewhere", () => {
  it("go to the end of a page that is not open, which Undo gives back", async () => {
    const files = await texts();
    expect(await putInOther({ kind: "gallery", name: "", rows: rows(["A", "B"]), page: at("D") })).toBe(true);
    expect((await vault.read(at("D"))).text).toContain("<!-- view gallery -->\n\n- [[A]]\n- [[B]]\n\n<!-- /view -->");
    expect(last().text).toBe("Put 2 pages in a gallery in “D”");
    expect(last().open).toBeDefined();
    await undoLast();
    // Without a history to go back in, the page says when it was written last.
    const back = await texts();
    expect({ ...back, [at("D")]: back[at("D")]!.replace(/updated: .*\n/, "") }).toEqual(files);
  });

  it("are refused by a locked page, and can start a page of their own", async () => {
    const files = await texts();
    expect(await putInOther({ kind: "list", name: "", rows: rows(["A"]), page: at("Shut") })).toBe(false);
    expect(await texts()).toEqual(files);
    expect(await newPageWith({ kind: "list", name: "Reading", rows: rows(["A", "B"]) })).toBe(true);
    const { path } = useWorkspace.getState().place;
    expect(noteAt(notes(), path!)?.title).toBe("Reading");
    expect((await vault.read(path!)).text).toContain("- [[A]]\n- [[B]]");
    expect(await texts()).toEqual(files);
  });
});
