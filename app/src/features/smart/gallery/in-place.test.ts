// A smart page made from inside another page: beside it, said once it stands
// there, and taken back whole with one Undo that leaves what was typed alone.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { FakeAuthor } from "../author/test-support/fake-author";
import { makeSmartBeside, withoutEmbed } from "./in-place";

vi.mock("../../workspace/reload", () => ({ reloadLists: vi.fn(async () => {}) }));

const PAGE = "projects/trip/pages/plan.md";
const MADE = "library/tracker.md";
const note = (path: string, title: string, project: string | null = null) => ({ path, id: path, title, kind: "page", project, tags: [], props: {}, modified: 1 }) as unknown as NoteMeta;

type Undo = { label: string; fits(): Promise<boolean> | boolean; run(say: () => void): Promise<boolean> };
const toasts: { text: string; how?: Undo }[] = [];
let files: Record<string, string>;
const trash = vi.fn(async (path: string) => `.trash/1/${path}` as string | null);

beforeEach(() => {
  toasts.length = 0;
  trash.mockClear();
  files = { [PAGE]: "---\nid: a\n---\nBefore\n\n![[tracker]]\n\nAfter\n", [MADE]: "made" };
  const client = {
    read: async (path: string) => ({ meta: note(path, path), text: files[path]!, hash: files[path]! }),
    saveBody: vi.fn(async (path: string, body: string, hash: string) => {
      if (hash !== files[path]) throw new Error("changed");
      files[path] = files[path]!.replace(/(---\n[^]*?---\n)[^]*/, (_all, head: string) => head + body);
      return { meta: note(path, path), hash: "new" };
    }),
  };
  useWorkspace.setState({ notes: [note(PAGE, "Plan", "trip"), note(MADE, "tracker")], client, trash, toast: (text: string, how?: Undo) => void toasts.push({ text, how }) } as never);
});

const make = async (author = new FakeAuthor()) => ({ author, made: await makeSmartBeside(PAGE, "tracker", author) });

describe("a smart page made in place", () => {
  it("is made in the page's project, and says so once it stands there", async () => {
    const { author, made } = await make();
    expect(author.made).toEqual([{ starter: "tracker", project: "trip" }]);
    expect(made!.embed).toBe("tracker");
    expect(toasts).toEqual([]);
    made!.placed(() => true);
    expect(toasts.map((t) => t.text)).toEqual(["Added “tracker” to this page"]);
  });

  it("goes back whole with one Undo: the page to the trash, the embed out of the editor", async () => {
    const { made } = await make();
    const takeOut = vi.fn(() => true);
    made!.placed(takeOut);
    const undo = toasts[0]!.how!;
    expect(await undo.fits()).toBe(true);
    expect(await undo.run(() => {})).toBe(true);
    expect(trash).toHaveBeenCalledWith(MADE, true, expect.anything());
    expect(takeOut).toHaveBeenCalledTimes(1);
    expect(files[PAGE]).toContain("![[tracker]]");
  });

  it("does not fit any more once something was written in it", async () => {
    const { made } = await make();
    made!.placed(() => true);
    files[MADE] = "made, and written in";
    expect(await toasts[0]!.how!.fits()).toBe(false);
  });

  it("leaves the embed when the page cannot go", async () => {
    const { made } = await make();
    const takeOut = vi.fn(() => true);
    made!.placed(takeOut);
    trash.mockResolvedValueOnce(null);
    expect(await toasts[0]!.how!.run(() => {})).toBe(false);
    expect(takeOut).not.toHaveBeenCalled();
  });

  it("takes only the embed out of the saved page when its editor has gone", async () => {
    const { made } = await make();
    made!.placed(() => false);
    expect(await toasts[0]!.how!.run(() => {})).toBe(true);
    expect(files[PAGE]).toBe("---\nid: a\n---\nBefore\n\nAfter\n");
  });

  it("says the first refusal, and makes nothing", async () => {
    const author = new FakeAuthor();
    author.newPage = async (_starter, project) => Promise.reject(new Error(project ? "The vault is read-only." : "Another reason."));
    expect((await make(author)).made).toBeNull();
    expect(toasts[0]!.text).toBe("The smart page could not be made: The vault is read-only.");
  });
});

it("takes one embed out of a page and nothing else", () => {
  expect(withoutEmbed("a\r\n\r\n![[x]]\r\n\r\nb\r\n", "x")).toBe("a\r\n\r\nb\r\n");
  expect(withoutEmbed("say ![[x]] here\n![[x]]\n", "x")).toBe("say  here\n![[x]]\n");
  expect(withoutEmbed("![[x]]", "x")).toBe("");
  expect(withoutEmbed("[[x]] ![[xy]]\n", "x")).toBeNull();
});
