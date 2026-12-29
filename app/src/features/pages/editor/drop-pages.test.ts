// Pages dropped into a page become links to them, not their files' paths.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { afterEach, describe, expect, it } from "vitest";

import { createKastenCrepe } from "./crepe";
import { linkPagesAt } from "./drop-pages";
import type { LinkProvider } from "./links";
import { openNote } from "./session";

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;

afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
});

const page = (path: string, title: string) => ({ path, title, icon: "" });
const links: LinkProvider = {
  pages: () => [page("library/trip.md", "Trip"), page("library/budget.md", "Budget")],
  linkText: (one) => (one.title === "Budget" ? "library/budget|Budget" : one.title),
  open: () => {},
};

async function open(body: string) {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root, {});
  return openNote(crepe, body);
}

const view = () => crepe!.editor.ctx.get(editorViewCtx);

/** Just before `text`, inside its line. */
function before(text: string): number {
  let at = -1;
  view().state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent.includes(text)) at = pos + 1 + node.textContent.indexOf(text);
  });
  return at;
}

describe("pages dropped into a page", () => {
  it("become links in the line, one after the other", async () => {
    const note = await open("See here.\n");
    expect(linkPagesAt(view(), links, ["library/trip.md", "library/budget.md"], before("here"))).toBe(true);
    expect(note.save()).toBe("See [[Trip]], [[library/budget|Budget]]here.\n");
  });

  it("take a line each between blocks", async () => {
    const note = await open("One.\n\nTwo.\n");
    expect(linkPagesAt(view(), links, ["library/trip.md", "library/budget.md"], before("Two") - 1)).toBe(true);
    expect(note.save()).toBe("One.\n\n[[Trip]]\n\n[[library/budget|Budget]]\n\nTwo.\n");
  });

  it("are left alone in code, and when there is no page to link to", async () => {
    const note = await open("Text.\n\n```js\nlet a;\n```\n");
    expect(linkPagesAt(view(), links, ["library/trip.md"], before("let"))).toBe(false);
    expect(linkPagesAt(view(), links, ["projects/a/boards/b.canvas"], before("Text"))).toBe(false);
    expect(note.save()).toBe("Text.\n\n```js\nlet a;\n```\n");
  });
});
