import { describe, expect, it } from "vitest";

import { TextSelection } from "@milkdown/kit/prose/state";

import { createKastenCrepe, viewOf } from "./crepe";
import { openNote } from "./session";

const PAGE = "Before\n\n## One\n<!-- look: steps -->\n\n* a\n* b\n\n1. x\n2. y\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nSee [the paper][p].\n\n[p]: https://example.org\n";

describe("the words of a page to look at", () => {
  it("are the page's own, with what was typed in the block it was typed in", async () => {
    const root = document.body.appendChild(document.createElement("div"));
    const crepe = await createKastenCrepe(root);
    const note = openNote(crepe, PAGE);
    const lines = (text: string) => text.split(/\n+/).filter(Boolean);
    expect(lines(note.words())).toEqual(lines(PAGE));
    const view = viewOf(crepe);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 7)).insertText(" all"));
    expect(lines(note.words())).toEqual(["Before all", ...lines(PAGE).slice(1)]);
    // Looking changes nothing of what is saved.
    expect(note.save()).toBe(PAGE.replace("Before", "Before all"));
    await crepe.destroy();
  });
});
