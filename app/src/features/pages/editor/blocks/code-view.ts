// A block of code on a page. Its text is there at once; the editor for it
// (code-editor.ts) loads with the first such block, or ahead of it while the
// window rests, and takes the text's place without moving anything.

import { codeBlockSchema } from "@milkdown/kit/preset/commonmark";
import type { Node } from "@milkdown/kit/prose/model";
import type { Decoration, DecorationSource, EditorView, NodeView } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { later } from "../../../../lib/later";
import { said } from "../../../../lib/said";
import { codePlaces, matchesIn } from "../find/find";
import { el } from "../ui/dom";
import { composing } from "../ui/ime";
import type { CodeBlockView } from "./code-editor";

const codeEditor = later(() => import("./code-editor").then((m) => m.makeCodeEditor()));

/** The languages a block can be written in; none before the code editor is here. */
export const codeLanguages = () => codeEditor.now()?.languages ?? [];

/** The blocks that wait for their editor. */
const waiting = new Set<CodeView>();

let coming = false;

function fetchEditor(): void {
  if (coming) return;
  coming = true;
  void codeEditor
    .fetch()
    .then(() => {
      for (const block of waiting) block.arrive();
    })
    .catch(said("Could not load the code editor", fetchEditor))
    .finally(() => (coming = false));
}

class CodeView implements NodeView {
  readonly dom = el("div", "milkdown-code-block");
  private readonly text = el("code", "");
  private inner: CodeBlockView | null = null;

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
    private marks: DecorationSource,
  ) {
    codePlaces.set(this.dom, (at) => this.inner?.place(at) ?? null);
    this.arrive();
    if (this.inner) return;
    const place = el("pre", "milkdown-code-block-placeholder");
    this.text.textContent = node.textContent;
    place.append(this.text);
    this.dom.append(place);
    // Takes the keys while the caret is in it, so that nothing typed before the editor is here is lost.
    this.dom.tabIndex = -1;
    this.dom.addEventListener("keydown", this.typed);
    waiting.add(this);
    fetchEditor();
  }

  /** The code editor takes over, if it is here. */
  arrive(): void {
    const code = codeEditor.now();
    if (!code || this.inner) return;
    const writing = this.dom.contains(document.activeElement);
    waiting.delete(this);
    this.dom.removeEventListener("keydown", this.typed);
    this.dom.removeAttribute("tabindex");
    this.inner = code.open(this.node, this.view, this.getPos);
    // This element is the block; the editor's own stands plainly in it.
    this.inner.dom.className = "";
    this.dom.replaceChildren(this.inner.dom);
    this.inner.mark(matchesIn(this.marks));
    if (this.dom.classList.contains("selected")) this.inner.selectNode();
    if (!writing) return;
    const pos = this.getPos();
    const { anchor, head } = this.view.state.selection;
    if (pos !== undefined) this.inner.setSelection(anchor - pos - 1, head - pos - 1);
  }

  private readonly typed = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || composing(event) || !this.view.editable) return;
    const text = event.key === "Enter" ? "\n" : event.key;
    if (text.length !== 1) return;
    event.preventDefault();
    event.stopPropagation();
    this.view.dispatch(this.view.state.tr.insertText(text));
  };

  update(node: Node, _around: readonly Decoration[], marks: DecorationSource): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.marks = marks;
    if (this.inner) {
      const taken = this.inner.update(node);
      if (taken) this.inner.mark(matchesIn(marks));
      return taken;
    }
    this.text.textContent = node.textContent;
    return true;
  }

  setSelection(anchor: number, head: number): void {
    if (this.inner) this.inner.setSelection(anchor, head);
    else this.dom.focus({ preventScroll: true });
  }

  selectNode(): void {
    this.dom.classList.add("selected");
    this.inner?.selectNode();
  }

  deselectNode(): void {
    this.dom.classList.remove("selected");
    this.inner?.deselectNode();
  }

  stopEvent(): boolean {
    return true;
  }

  destroy(): void {
    waiting.delete(this);
    this.inner?.destroy();
  }
}

export const codeView = $view(codeBlockSchema.node, () => (node, view, getPos, _around, marks) => new CodeView(node, view, getPos, marks));
