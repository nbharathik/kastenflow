// `![[Trip#view:Board]]` on its own line shows that view of the project, live;
// the slash menu offers the project's views on its pages; the Markdown stays a link.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createKastenCrepe } from "../crepe";
import type { LinkProvider } from "../links";
import { startSlash } from "../menus/slash";
import { openNote } from "../session";

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;

afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
  document.querySelector(".kasten-menu")?.remove();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function provider(inProject = true) {
  const unmount = vi.fn();
  const links = {
    pages: () => [],
    open: vi.fn(),
    projectViews: () => (inProject ? [{ value: "Trip#view:Board", label: "Project board", icon: "icon:kanban", description: "Tasks by status.", keywords: ["board"] }] : []),
    mountProjectView: vi.fn((host: HTMLElement, project: string, name: string) => {
      host.textContent = `${name} of ${project || "this project"}`;
      return unmount;
    }),
    openProjectView: vi.fn(),
  } satisfies LinkProvider;
  return { links, unmount };
}

async function open(body: string, links: LinkProvider) {
  root = document.createElement("div");
  root.className = "kasten-page-editor";
  document.body.append(root);
  crepe = await createKastenCrepe(root, { links });
  return openNote(crepe, body);
}

const embeds = () => [...root!.querySelectorAll(".kasten-project-embed")];
const heads = () => embeds().map((e) => e.querySelector(".kasten-embed-title")!.textContent);

describe("a project's view in a page", () => {
  it("is drawn alone on a line, in a column too, and the text stays as it was", async () => {
    const { links } = provider();
    const body = "![[Trip#view:Board]]\n\n<!-- columns -->\n\n![[#view:Tasks]]\n\n<!-- column -->\n\n![[Move#view:Timeline]]\n\n<!-- /columns -->\n\nSee ![[Trip#view:Board]] there.\n";
    const session = await open(body, links);
    expect(heads()).toEqual(["Board", "Tasks", "Move › Timeline"]);
    expect(links.mountProjectView.mock.calls.map(([, project, name]) => [project, name])).toEqual([["Trip", "Board"], ["", "Tasks"], ["Move", "Timeline"]]);
    expect(session.save()).toBe(body);
  });

  it("opens in its project from its button, and lets go of the view when it is deleted", async () => {
    const { links, unmount } = provider();
    await open("![[Trip#view:Board]]\n\nWords\n", links);
    const button = embeds()[0]!.querySelector(".kasten-live-name")!;
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    expect(links.openProjectView).toHaveBeenCalledWith("Trip", "Board", "here");
    const view = crepe!.editor.ctx.get(editorViewCtx);
    view.dispatch(view.state.tr.delete(0, view.state.doc.child(0).nodeSize));
    await settle();
    expect(embeds()).toHaveLength(0);
    expect(unmount).toHaveBeenCalledTimes(1);
  });

  it("is in the slash menu of a project's pages only", async () => {
    for (const inProject of [true, false]) {
      const { links } = provider(inProject);
      const session = await open("", links);
      const view = crepe!.editor.ctx.get(editorViewCtx);
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
      startSlash(view, 1);
      view.dispatch(view.state.tr.insertText("project board"));
      const found = [...document.querySelectorAll<HTMLElement>(".kasten-menu [role=option], .kasten-menu [role=menuitem]")].filter((e) => e.textContent?.includes("Project board"));
      expect(found).toHaveLength(inProject ? 1 : 0);
      if (inProject) {
        view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        expect(session.save()).toContain("![[Trip#view:Board]]");
      }
      await crepe!.destroy();
      root!.remove();
    }
    crepe = undefined;
  });

  it("has no name of its own over a part of Home, which has it in it", async () => {
    const { links } = provider();
    await open("![[#view:Today]]\n\n![[#view:Board]]\n", { ...links, isHomePart: (_project: string, name: string) => name === "Today" });
    expect(embeds().map((e) => e.classList.contains("is-part"))).toEqual([true, false]);
    expect(embeds().map((e) => e.querySelector<HTMLElement>(".kasten-embed-head")!.hidden)).toEqual([true, false]);
  });

  it("has the parts of Home first in the slash menu, and the project's views last", async () => {
    const { links } = provider();
    const view = (label: string, home: boolean) => ({ value: `#view:${label}`, label, icon: "icon:home", description: "", keywords: [], home });
    await open("", { ...links, projectViews: () => [view("Today", true), view("Board", false)] });
    const editor = crepe!.editor.ctx.get(editorViewCtx);
    editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));
    startSlash(editor, 1);
    const keys = [...document.querySelectorAll<HTMLElement>(".kasten-menu-item")].map((item) => item.dataset.key);
    expect(keys[0]).toBe("home-part-today");
    expect(keys).not.toContain("project-view-today");
    expect(keys.indexOf("project-view-board")).toBeGreaterThan(keys.indexOf("text"));
  });
});
