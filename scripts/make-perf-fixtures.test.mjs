import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCK_COUNT, FRONTMATTER, MIX, blocks, generate, matches } from "./make-perf-fixtures.mjs";

test("two generations are byte-identical", () => {
  assert.equal(generate(), generate());
});

test("the page has exactly 1,000 blocks in the planned mix", () => {
  const list = blocks();
  assert.equal(list.length, BLOCK_COUNT);
  for (const [kind, count] of Object.entries(MIX)) {
    assert.equal(list.filter((b) => b.kind === kind).length, count, kind);
  }
});

test("the file starts with the frontmatter and ends with one newline", () => {
  const text = generate();
  assert.ok(text.startsWith(FRONTMATTER));
  assert.ok(text.startsWith("---\nid: "));
  assert.ok(text.includes("title: Perf long page\ntype: page\n"));
  assert.ok(text.endsWith("\n") && !text.endsWith("\n\n"));
});

test("about a tenth of the paragraphs carry a wiki link", () => {
  const paragraphs = blocks().filter((b) => b.kind === "paragraph");
  const linked = paragraphs.filter((b) => /\[\[Project \d+\]\]/.test(b.text)).length;
  assert.ok(linked > 30 && linked < 90, `linked ${linked}`);
});

test("matches is false on a changed text", () => {
  const text = generate();
  assert.equal(matches(text, text), true);
  assert.equal(matches(`${text}x`, text), false);
  assert.equal(matches(text.replace("Perf", "Perk"), text), false);
});
