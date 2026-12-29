// Addresses as people type them lead somewhere, and the file says them plainly.

import type { Crepe } from "@milkdown/crepe";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it } from "vitest";

import { createKastenCrepe, viewOf } from "../crepe";
import { openNote } from "../session";
import { wholeAddress } from "./typed-address";

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;

afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
});

async function page(body: string) {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root);
  const note = openNote(crepe, body);
  const view = viewOf(crepe);
  const type = (text: string) => {
    for (const char of text) {
      const { from, to } = view.state.selection;
      if (!view.someProp("handleTextInput", (f) => f(view, from, to, char, () => view.state.tr))) view.dispatch(view.state.tr.insertText(char, from, to));
    }
  };
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
  const links = () => {
    const found: [string, string][] = [];
    view.state.doc.descendants((node) => void node.marks.filter((m) => m.type.name === "link").forEach((m) => found.push([node.text!, String(m.attrs.href)])));
    return found;
  };
  return { note, view, type, links };
}

describe("addresses typed in the text", () => {
  it("links a mail address and `www.` as they are typed, with no backslash in the file", async () => {
    const { note, type, links } = await page("Mail\n");
    type(" me@home,");
    expect(note.save()).toBe("Mail me@home,\n");
    type(" me@example.com or www.example.org.");
    expect(links()).toEqual([
      ["me@example.com", "mailto:me@example.com"],
      ["www.example.org", "http://www.example.org"],
    ]);
    expect(note.save()).toBe("Mail me@home, me@example.com or www.example.org.\n");
  });

  it("takes the link off again when the address is none any more", async () => {
    const { view, type, links } = await page("Mail\n");
    type(" me@example.com");
    const { from } = view.state.selection;
    view.dispatch(view.state.tr.delete(from - 3, from));
    expect(links()).toEqual([]);
  });

  it("keeps the link of words given one", async () => {
    const { note, type } = await page("See\n");
    type(" [text](https://example.com/a) and `[b](https://example.com/b)` and [c](https://example.com/C_(d))");
    expect(note.save()).toBe("See [text](https://example.com/a) and `[b](https://example.com/b)` and [c](https://example.com/C_(d))\n");
  });

  it("shows the page in place that `![[Page]]` names", async () => {
    const { note, type } = await page("See\n");
    type(" ![[Trip plan#Budget]] and [[Hotels]]");
    expect(note.save()).toBe("See ![[Trip plan#Budget]] and [[Hotels]]\n");
  });
});

describe("addresses typed into the link field", () => {
  it("completes a site and a mail address, and leaves files and whole addresses", () => {
    expect(["example.com/a", "me@example.com", "https://example.com", "../notes/a.md", "notes.md", "#part", "kasten:x"].map(wholeAddress)).toEqual([
      "https://example.com/a",
      "mailto:me@example.com",
      "https://example.com",
      "../notes/a.md",
      "notes.md",
      "#part",
      "kasten:x",
    ]);
  });
});
