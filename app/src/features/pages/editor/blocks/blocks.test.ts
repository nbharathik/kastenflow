// Callouts, toggles and colours: what Markdown becomes in the editor, and what
// the editor writes back after an edit.

import type { Crepe } from "@milkdown/crepe";
import { commandsCtx, editorViewCtx, schemaCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createKastenCrepe } from "../crepe";
import { milkdownCodec, topLevel } from "../milkdown-codec";
import { openNote } from "../session";
import { applyColor } from "./color";
import { wrapInCalloutCommand } from "./callout";
import { wrapInToggleCommand } from "./toggle";

let crepe: Crepe;
let root: HTMLElement;

beforeAll(async () => {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root);
});

afterAll(async () => {
  await crepe.destroy();
  root.remove();
});

const ctx = () => crepe.editor.ctx;
const view = () => ctx().get(editorViewCtx);
const parse = (md: string) => milkdownCodec(ctx()).parse(md);
const serialize = (nodes: Node[]) => milkdownCodec(ctx()).serialize(nodes).replace(/\n$/, "");

/** Opens `body`, applies `edit` to the view, and returns what would be saved. */
function editAndSave(body: string, edit: () => void): string {
  const note = openNote(crepe, body);
  edit();
  return note.save();
}

/** Sets attributes on the first node of the given type. */
function setAttrs(type: string, attrs: Record<string, unknown>) {
  const { state } = view();
  let pos = -1;
  state.doc.descendants((node, p) => {
    if (pos < 0 && node.type.name === type) pos = p;
    return pos < 0;
  });
  const node = state.doc.nodeAt(pos)!;
  view().dispatch(state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
}

/** Writes `text` in place of the first title there is. */
function retitle(text: string) {
  const { state } = view();
  let at = { from: -1, to: -1 };
  state.doc.descendants((node, p) => {
    if (at.from < 0 && node.type.name.endsWith("_title")) at = { from: p + 1, to: p + 1 + node.content.size };
    return at.from < 0;
  });
  view().dispatch(state.tr.insertText(text, at.from, at.to));
}

describe("callouts", () => {
  it("turn a [!kind] quote into a callout with its body", () => {
    const [callout] = parse("> [!tip] Idea\n> Use image hashes.");
    expect(callout?.type.name).toBe("callout");
    expect(callout?.attrs).toEqual({ kind: "tip", fold: "" });
    expect(callout?.firstChild?.type.name).toBe("callout_title");
    expect(callout?.firstChild?.textContent).toBe("Idea");
    expect(callout?.lastChild?.textContent).toBe("Use image hashes.");
  });

  it("read the title as text, with its formatting, and keep the fold marker", () => {
    const [callout] = parse("> [!info]- **Bold** title\n> body");
    expect(callout?.attrs).toEqual({ kind: "info", fold: "-" });
    expect(callout?.firstChild?.textContent).toBe("Bold title");
    expect(callout?.firstChild?.firstChild?.marks[0]?.type.name).toBe("strong");
    expect(serialize([callout!])).toBe("> [!info]- **Bold** title\n> body");
  });

  it("write a header-only callout back as one line", () => {
    const [callout] = parse("> [!warning]");
    expect(callout?.type.name).toBe("callout");
    expect(serialize([callout!])).toBe("> [!warning]");
  });

  it("leave escaped and ordinary quotes alone", () => {
    expect(parse("> \\[!note] literal")[0]?.type.name).toBe("blockquote");
    expect(parse("> just a quote")[0]?.type.name).toBe("blockquote");
  });

  it("save a title change as the header line only", () => {
    const body = "> [!tip] Idea\n> Use image hashes.\n";
    const saved = editAndSave(body, () => {
      setAttrs("callout", { kind: "warning" });
      retitle("Better idea");
    });
    expect(saved).toBe("> [!warning] Better idea\n> Use image hashes.\n");
  });

  it("wrap the current block from a command", () => {
    const saved = editAndSave("Remember this\n", () => {
      view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, 1)));
      ctx().get(commandsCtx).call(wrapInCalloutCommand.key, "tip");
    });
    expect(saved).toBe("> [!tip]\n> Remember this\n");
  });
});

describe("toggles", () => {
  const toggle = "<details>\n<summary>Toggle title</summary>\n\nBody with **bold**.\n\n</details>";

  it("turn details into a toggle with its summary and body", () => {
    const [node] = parse(toggle);
    expect(node?.type.name).toBe("toggle");
    expect(node?.attrs).toEqual({ open: false });
    expect(node?.firstChild?.textContent).toBe("Toggle title");
    expect(node?.child(1).textContent).toBe("Body with bold.");
    expect(serialize([node!])).toBe(toggle);
  });

  it("read the one-line form and the open attribute", () => {
    const [node] = parse("<details open><summary>Open</summary>\n\nx\n\n</details>");
    expect(node?.attrs).toEqual({ open: true });
    expect(node?.firstChild?.textContent).toBe("Open");
  });

  it("nest", () => {
    const [outer] = parse("<details>\n<summary>Outer</summary>\n\n<details>\n<summary>Inner</summary>\n\ndeep\n\n</details>\n\n</details>");
    expect(outer?.type.name).toBe("toggle");
    expect(outer?.child(1).type.name).toBe("toggle");
    expect(outer?.child(1).firstChild?.textContent).toBe("Inner");
  });

  it("hold links, formatting and formulas in the title, and other apps' tags read as formatting", () => {
    const md = "<details>\n<summary>**Plan** for [[Trip|the trip]], $x^2$ and [a site](https://a.org)</summary>\n\nx\n\n</details>";
    const [node] = parse(md);
    const kinds: string[] = [];
    node!.firstChild!.forEach((n) => void kinds.push(n.isText ? n.marks.map((m) => m.type.name).join() || "text" : n.type.name));
    expect(kinds).toEqual(["strong", "text", "wiki_link", "text", "math_inline", "text", "link"]);
    expect(serialize([node!])).toBe(md);
    const [github] = parse("<details>\n<summary><b>Click me</b> &amp; see</summary>\n\nx\n\n</details>");
    expect(github!.firstChild!.textContent).toBe("Click me & see");
    expect(github!.firstChild!.firstChild!.marks[0]!.type.name).toBe("strong");
  });

  it("read a title that looks like a list or a heading as the words it is", () => {
    for (const title of ["1. First", "# Not a heading", "- dash", "> quote", "a_b_c"]) {
      const [node] = parse(`<details>\n<summary>${title}</summary>\n\nx\n\n</details>`);
      expect(node!.firstChild!.textContent).toBe(title);
      expect(parse(serialize([node!]))[0]!.firstChild!.textContent).toBe(title);
    }
  });

  it("leave an unclosed details block as raw HTML", () => {
    expect(topLevel(view().state.doc).length).toBeGreaterThan(0);
    const nodes = parse("<details>\n<summary>Never closed</summary>\n\ntext");
    expect(nodes.some((n) => n.type.name === "toggle")).toBe(false);
  });

  it("count as one block, so editing inside rewrites only the toggle", () => {
    const body = `* star  bullet\n\n${toggle}\n\nAfter   it.\n`;
    const saved = editAndSave(body, () => retitle("Renamed"));
    expect(saved).toBe(`* star  bullet\n\n${toggle.replace("Toggle title", "Renamed")}\n\nAfter   it.\n`);
  });

  it("wrap the current block from a command", () => {
    const saved = editAndSave("Hidden detail\n", () => {
      view().dispatch(view().state.tr.setSelection(TextSelection.create(view().state.doc, 1)));
      ctx().get(commandsCtx).call(wrapInToggleCommand.key);
    });
    expect(saved).toBe("<details>\n<summary></summary>\n\nHidden detail\n\n</details>\n");
  });
});

describe("colours", () => {
  const marksOf = (node: Node | undefined) => {
    const found: string[] = [];
    node?.descendants((n) => {
      for (const m of n.marks) found.push(`${m.type.name}:${String(m.attrs.color ?? "")}`);
    });
    return found.sort();
  };

  it("turn Notion-colour spans into marks and write them back", () => {
    const md = 'Plain <span style="color: red">red</span> and <span style="background-color: yellow">**marked**</span>.';
    const [p] = parse(md);
    expect(marksOf(p)).toEqual(["bg_color:yellow", "strong:", "text_color:red"]);
    // Marks nest in schema order, so bold lands outside the span; it renders
    // the same, and untouched blocks keep their original bytes anyway.
    const written = serialize([p!]);
    expect(written).toBe('Plain <span style="color: red">red</span> and **<span style="background-color: yellow">marked</span>**.');
    expect(marksOf(parse(written)[0])).toEqual(marksOf(p));
  });

  it("leave other colours as raw HTML", () => {
    const [p] = parse('<span style="color: crimson">x</span>');
    expect(marksOf(p)).toEqual([]);
  });

  it("colour a selection", () => {
    const saved = editAndSave("Make this blue\n", () => {
      const { state } = view();
      const type = ctx().get(schemaCtx).marks.text_color!;
      view().dispatch(state.tr.setSelection(TextSelection.create(state.doc, 11, 15)));
      view().dispatch(applyColor(view().state, type, "blue"));
    });
    expect(saved).toBe('Make this <span style="color: blue">blue</span>\n');
  });
});
