// Another version of the open page goes into its editor block by block: the
// page then writes exactly that version, and the caret, the undo of what was
// typed and the blocks that did not change stay.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { afterEach, describe, expect, it } from "vitest";

import { createKastenCrepe } from "./crepe";
import { openNote, type OpenNote } from "./session";

const PARTS = [
  "# Plan\n",
  "First line with *some* words.\n",
  "Setext heading\n===\n",
  "* one\n* two\n* three\n",
  "1. first\n2. second\n",
  "- [ ] to do\n- [x] done\n",
  "| a | b |\n|---|:-:|\n| 1 | 2 |\n| 3 | 4 |\n",
  "```ts\nconst a = 1;\n```\n",
  "> [!note] Mind\n> the gap\n",
  "> A quote\n> goes on\n",
  "---\n",
  "Last **bold** line, with a [link](https://example.org) and [[Page]].\n",
  "<div>kept</div>\n",
];

let crepe: Crepe | null = null;
afterEach(async () => {
  await crepe?.destroy();
  crepe = null;
});

async function open(body: string): Promise<{ note: OpenNote; view: EditorView }> {
  const root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root);
  const note = openNote(crepe, body);
  return { note, view: crepe.editor.ctx.get(editorViewCtx) };
}
const take = (note: OpenNote, view: EditorView, body: string) => note.takeIn(body, (tr) => view.dispatch(tr));
const caretIn = (view: EditorView, words: string, offset = words.length) => {
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    const found = node.isText ? node.text!.indexOf(words) : -1;
    if (at < 0 && found >= 0) at = pos + found + offset;
  });
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
};
const before = (view: EditorView) => view.state.selection.$head.parent.textBetween(0, view.state.selection.$head.parentOffset);

describe("another version of the open page", () => {
  it("goes in with the caret, the blocks that did not change and the undo as they were", async () => {
    const { note, view } = await open("One two three\n\nMiddle here\n\nLast line\n");
    caretIn(view, "Middle");
    view.dispatch(view.state.tr.insertText("!"));
    const [first] = view.dom.children;
    expect(take(note, view, "New on top\n\nOne two three\n\nMiddle! here, and more\n\nLast\n")).toBe(true);
    expect(note.save()).toBe("New on top\n\nOne two three\n\nMiddle! here, and more\n\nLast\n");
    expect(before(view)).toBe("Middle!");
    expect(view.dom.contains(first!)).toBe(true);
    // Undo takes back what was typed, not what came in.
    undo(view.state, view.dispatch);
    expect(note.save()).toBe("New on top\n\nOne two three\n\nMiddle here, and more\n\nLast\n");
  });

  it("leaves the space someone typed before the next word", async () => {
    const { note, view } = await open("One\n\n- item\n\nTwo\n");
    for (const [line, came] of [["One", "One\n\n- item\n\nTwo new\n"], ["item", "One word\n\n- an item\n\nTwo new\n"]] as const) {
      caretIn(view, line);
      view.dispatch(view.state.tr.insertText(" "));
      expect(take(note, view, came)).toBe(true);
      expect(note.save()).toBe(came);
      view.dispatch(view.state.tr.insertText("word"));
    }
    expect(note.save()).toBe("One word\n\n- an item word\n\nTwo new\n");
  });

  it("leaves the empty line someone is about to write in", async () => {
    const { note, view } = await open("One\n\nTwo\n");
    const empty = view.state.schema.nodes.paragraph!.create();
    view.dispatch(view.state.tr.insert(view.state.doc.child(0).nodeSize, empty));
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.doc.child(0).nodeSize + 1)));
    expect(take(note, view, "One\n\nTwo\n\nThree\n")).toBe(true);
    expect(view.state.selection.$head.parent.childCount).toBe(0);
    view.dispatch(view.state.tr.insertText("Mine"));
    expect(note.save()).toBe("One\n\nMine\n\nTwo\n\nThree\n");
  });

  it("knows which block, and which item of a list, the caret is in", async () => {
    const body = "Text\n\n- one\n- two\n- three\n\nEnd\n";
    const { note, view } = await open(body);
    caretIn(view, "two");
    const item = note.caretBlock()!;
    expect(body.slice(item.from, item.to)).toContain("two");
    expect(body.slice(item.from, item.to)).not.toMatch(/one|three/);
    caretIn(view, "End");
    const end = note.caretBlock()!;
    expect(body.slice(end.from, end.to)).toBe("End");
  });

  it("takes any version after any other, with its exact bytes", async () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const parts = PARTS.slice();
    const { note, view } = await open(parts.join("\n"));
    for (let round = 0; round < 60; round++) {
      for (let n = 0; n <= random(3); n++) {
        const at = random(parts.length);
        const how = random(4);
        if (how === 0 && parts.length > 3) parts.splice(at, 1);
        else if (how === 1) parts.splice(at, 0, PARTS[random(PARTS.length)]!);
        else if (how === 2) parts.push(...parts.splice(at, 1));
        else parts[at] = parts[at]!.replace(/(one|two|line|const|gap|quote|first|3|Plan)/, (word) => `${word}${round}`);
      }
      const body = parts.join("\n");
      expect(take(note, view, body), body).toBe(true);
      expect(note.save()).toBe(body);
    }
  });
});
