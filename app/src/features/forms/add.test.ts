// What a form may never do: make half a page, more than one, or lose words.

import { beforeEach, describe, expect, test, vi } from "vitest";

import type { PropDef, VaultClient } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { addEntry, type Adding } from "./add";
import { edit, forgetForms, formKey, hand, moveDraft, putBack, stateOf } from "./drafts";
import { check, isBlank, withAnswer, type Entry } from "./entry";
import type { FormField } from "./spec";

const def = (key: string, type: PropDef["type"], options: string[] = []): PropDef => ({ key, type, options }) as PropDef;
const FIELDS: FormField[] = [
  { def: def("author", "text"), required: true },
  { def: def("pages", "number"), required: false },
  { def: def("status", "select", ["To read", "Read"]), required: false },
  { def: def("read_on", "date"), required: false },
  { def: def("owned", "checkbox"), required: false },
  { def: def("where", "url"), required: false },
];
const KEY = formKey("reading log form.md", "reading-log");
const SEED = {
  "tags/reading-log.yaml": "name: reading-log\nproperties:\n  - {key: author, type: text}\n  - {key: pages, type: number}\n",
  "library/old.md": "---\ntitle: Old\ntags: [reading-log]\n---\nOld\n",
};
const HOW: Adding = { tag: "reading-log", fields: FIELDS, project: null };

let vault: VaultClient;
const workspace = () => useWorkspace.getState();

const filled = (): Entry => {
  let entry: Entry = { title: "Middlemarch", body: "Slow, and worth it.", answers: {} };
  entry = withAnswer(entry, "author", { value: "George Eliot" });
  entry = withAnswer(entry, "pages", { value: "1,250" });
  entry = withAnswer(entry, "status", { text: "read" });
  entry = withAnswer(entry, "read_on", { text: "2026-10-02" });
  entry = withAnswer(entry, "owned", { value: true });
  return withAnswer(entry, "where", { value: "example.org/m" });
};
const add = () => addEntry(KEY, check(FIELDS, stateOf(KEY).entry), HOW);

beforeEach(async () => {
  localStorage.clear();
  forgetForms();
  vault = new MemoryVault(SEED);
  await workspace().connect({ client: vault });
  useWorkspace.setState({ toasts: [] });
});

describe("an entry", () => {
  test("becomes exactly one page with these properties, and Undo takes it away", async () => {
    const before = (await vault.list()).map((n) => n.path);
    edit(KEY, filled());
    expect(await add()).toBe(true);
    const after = (await vault.list()).filter((n) => !before.includes(n.path));
    expect(after).toHaveLength(1);
    const page = after[0]!;
    expect(page.title).toBe("Middlemarch");
    expect(page.tags).toEqual(["reading-log"]);
    expect(page.props).toMatchObject({ author: "George Eliot", pages: 1250, status: "Read", read_on: "2026-10-02", owned: true, where: "https://example.org/m" });
    expect((await vault.read(page.path)).text).toContain("Slow, and worth it.");
    expect(stateOf(KEY)).toMatchObject({ entry: { title: "", body: "", answers: {} }, sent: [] });
    expect(localStorage.length === 0 || ![...Array(localStorage.length).keys()].some((i) => localStorage.key(i)!.startsWith("kasten.form:"))).toBe(true);

    const notice = workspace().toasts.at(-1)!;
    expect(notice.text).toBe("Added “Middlemarch”");
    expect(notice.action?.label).toBe("Undo");
    await notice.action!.run();
    expect((await vault.list()).map((n) => n.path).sort()).toEqual([...before].sort());
  });

  test("the vault refuses comes back into the fields, with the reason", async () => {
    vi.spyOn(vault, "create").mockRejectedValue(new Error("The disk is full"));
    useWorkspace.setState({ client: vault });
    edit(KEY, filled());
    expect(await add()).toBe(false);
    expect(stateOf(KEY)).toMatchObject({ entry: filled(), sent: [], why: "The disk is full" });
    forgetForms();
    expect(stateOf(KEY).entry).toEqual(filled());
  });

  test("the vault refuses while the next is being typed waits beside it", async () => {
    let refuse: (why: Error) => void = () => {};
    vi.spyOn(vault, "create").mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
    useWorkspace.setState({ client: vault });
    edit(KEY, filled());
    const adding = add();
    const next: Entry = { title: "Emma", body: "", answers: {} };
    edit(KEY, next);
    refuse(new Error("The disk is full"));
    await adding;
    expect(stateOf(KEY).entry).toEqual(next);
    expect(stateOf(KEY).sent).toMatchObject([{ entry: filled(), why: "The disk is full" }]);
    putBack(KEY, stateOf(KEY).sent[0]!.id);
    expect(stateOf(KEY).entry).toEqual(filled());
    expect(stateOf(KEY).sent).toMatchObject([{ entry: next }]);
  });

  test("that is not right writes nothing", async () => {
    const create = vi.spyOn(vault, "create");
    edit(KEY, withAnswer(filled(), "pages", { value: "many" }));
    expect(await add()).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(stateOf(KEY).entry.title).toBe("Middlemarch");
  });
});

describe("a draft", () => {
  test("is there again in a new window, and so is an entry the last one did not see through", () => {
    edit(KEY, filled());
    forgetForms();
    expect(stateOf(KEY).entry).toEqual(filled());
    hand(KEY, { title: "", body: "", answers: {} });
    forgetForms();
    expect(isBlank(stateOf(KEY).entry)).toBe(true);
    expect(stateOf(KEY).sent[0]).toMatchObject({ entry: filled(), why: expect.stringContaining("not certain") });
  });

  test("goes along to another tag, beside what is there", () => {
    const other = formKey("reading log form.md", "book");
    edit(KEY, filled());
    moveDraft(KEY, other);
    expect(stateOf(other).entry).toEqual(filled());
    expect(isBlank(stateOf(KEY).entry)).toBe(true);
    edit(KEY, { title: "Emma", body: "", answers: {} });
    moveDraft(KEY, other);
    expect(stateOf(other).entry).toEqual(filled());
    expect(stateOf(other).sent.map((one) => one.entry.title)).toEqual(["Emma"]);
  });

  test("written in another window shows here", () => {
    expect(isBlank(stateOf(KEY).entry)).toBe(true);
    localStorage.setItem(`kasten.form:${KEY}`, JSON.stringify({ entry: filled(), sent: [] }));
    window.dispatchEvent(new StorageEvent("storage", { key: `kasten.form:${KEY}` }));
    expect(stateOf(KEY).entry).toEqual(filled());
  });
});
