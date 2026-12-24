// Menus opened over a page go when the page does, so none is left on screen
// acting on an editor that has gone.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createKastenCrepe } from "../crepe";
import type { LinkProvider } from "../links";
import { openNote } from "../session";

const links: LinkProvider = {
  pages: () => [{ title: "Trip plan" }],
  open: vi.fn(),
};

let root: HTMLElement | undefined;
let crepe: Crepe | undefined;

afterEach(async () => {
  await crepe?.destroy();
  crepe = undefined;
  root?.remove();
  document.querySelectorAll(".kasten-menu").forEach((el) => el.remove());
});

async function open(body: string) {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root, { links });
  openNote(crepe, body);
  return crepe.editor.ctx.get(editorViewCtx);
}

describe("menus over a page", () => {
  it("close when its editor goes", async () => {
    const view = await open("One\n");
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(document.querySelector('.kasten-menu[aria-label="Block menu"]')).not.toBeNull();
    await crepe!.destroy();
    crepe = undefined;
    expect(document.querySelector(".kasten-menu")).toBeNull();
  });
});
