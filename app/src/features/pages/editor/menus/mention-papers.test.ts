// Citing by typing: `@` finds papers beside dates and pages, `[@` only papers.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { useWorkspace } from "../../../workspace/store";
import { resetBook } from "../cite/book";

const entry = (key: string, author: string, year: string, title: string) => ({ key, type: "article", fields: { author, year, title } });
const file = { path: "sources/references.bib", managed: true, exists: true, hash: "h", bytes: 1, problem: null };
const entries = [entry("vaswani2017attention", "Vaswani, Ashish", "2017", "Attention is all you need"), entry("devlin2019bert", "Devlin, Jacob", "2019", "BERT")];

const editor = useTestEditor({ links: { pages: () => [], open: vi.fn(), create: vi.fn() } });
const keys = () => [...document.querySelectorAll<HTMLElement>(".kasten-menu .kasten-menu-item")].map((row) => row.dataset.key);

beforeEach(() => {
  resetBook();
  useWorkspace.setState({ client: { bibliography: async () => ({ managed: { ...file, entries }, external: [], duplicates: [] }) } as never });
});
afterEach(() => {
  editor.press("Escape");
  useWorkspace.setState({ client: null });
});

it("@ and a name cites the paper", async () => {
  editor.open("x\n").caret("x", true);
  editor.type(" @vasw");
  await vi.waitFor(() => expect(keys()).toEqual(["cite:0:vaswani2017attention"]));
  editor.press("Enter");
  expect(editor.save()).toBe("x [@vaswani2017attention]\n");
});

it("[@ lists papers alone, takes a page number, and closes its bracket", async () => {
  editor.open("x\n").caret("x", true);
  editor.type(" [@");
  await vi.waitFor(() => expect(keys()).toHaveLength(2));
  editor.type("bert, p. 4");
  editor.press("Enter");
  editor.type(" and [see @some2000; @vasw");
  editor.press("Enter");
  expect(editor.save()).toBe("x [@devlin2019bert, p. 4] and [see @some2000; @vaswani2017attention]\n");
});

it("leaves a citation written out by hand as it is", async () => {
  editor.open("x\n").caret("x", true);
  editor.type(" [@vaswani2017attention; @devlin2019bert] and [[ @x");
  expect(editor.save()).toContain("x [@vaswani2017attention; @devlin2019bert] and");
});
