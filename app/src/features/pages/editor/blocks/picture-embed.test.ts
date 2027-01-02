// `![[photo.png]]` on its own line shows the picture; in a sentence it stays a
// link, and the Markdown stays as it was written.

import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { FileProvider } from "../files";
import type { LinkProvider } from "../links";

const files: FileProvider = { save: vi.fn(async () => ""), url: (src) => `vault:${src}` };
const links: LinkProvider = {
  pages: () => [],
  open: vi.fn(),
  create: vi.fn(async () => null),
  embed: (title) =>
    title === "Garden" ? { stamp: "1", load: async () => ({ title: "Garden", markdown: "Words\n\n![[beds.webp|The beds]]\n\nand ![[beds.webp]] in a line\n", url: (src: string) => `garden:${src}` }) } : null,
  openFile: vi.fn(() => true),
};
const editor = useTestEditor({ links, files });

const box = () => editor.view.dom.querySelector<HTMLElement>(".kasten-picture-embed");
const picture = () => box()?.querySelector("img") ?? null;
const failed = () => picture()!.dispatchEvent(new Event("error"));

describe("a picture shown by its name", () => {
  it("comes from assets/, as wide as it says, and its Markdown stays", () => {
    const note = editor.open("Above\n\n![[My garden.PNG|300x200]]\n");
    expect(picture()!.getAttribute("src")).toBe("vault:/assets/My garden.PNG");
    expect(picture()!.width).toBe(300);
    expect(picture()!.alt).toBe("My garden");
    expect(note.save()).toBe("Above\n\n![[My garden.PNG|300x200]]\n");
  });

  it("says its words, and is taken from the folder it names", () => {
    editor.open("![[assets/2024/plan 100%.jpg|The plan]]\n");
    expect(picture()!.getAttribute("src")).toBe("vault:/assets/2024/plan 100%25.jpg");
    expect(picture()!.alt).toBe("The plan");
    expect(picture()!.hasAttribute("width")).toBe(false);
  });

  it("is looked for beside the page too, and a line says when there is none", () => {
    editor.open("![[photo.png]]\n");
    failed();
    expect(picture()!.getAttribute("src")).toBe("vault:photo.png");
    failed();
    expect(picture()).toBeNull();
    expect(box()!.textContent).toBe("No picture called “photo.png”.");
  });

  it("is picked by a click and opens nothing", () => {
    editor.open("![[flower.png]]\n");
    for (const type of ["mousedown", "click"]) picture()!.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
    expect(links.openFile).not.toHaveBeenCalled();
    expect(picture()).not.toBeNull();
  });

  it("stays a link in a sentence, and without the mark that shows it", () => {
    editor.open("See ![[photo.png]] there\n\n[[photo.png]]\n");
    expect(box()).toBeNull();
    expect(editor.view.dom.querySelectorAll("[data-wiki-link='photo.png']")).toHaveLength(2);
  });

  it("shows in a page that is shown in this one", async () => {
    editor.open("![[Garden]]\n");
    await vi.waitFor(() => expect(picture()).not.toBeNull());
    expect(picture()!.getAttribute("src")).toBe("garden:/assets/beds.webp");
    expect(picture()!.alt).toBe("The beds");
    expect(editor.view.dom.querySelectorAll(".kasten-picture-embed")).toHaveLength(1);
  });
});
