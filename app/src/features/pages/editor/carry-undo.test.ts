import { closeHistory, history, undo, undoDepth } from "@milkdown/kit/prose/history";
import { Schema } from "@milkdown/kit/prose/model";
import { EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { describe, expect, it } from "vitest";

import { carryOf, takeCarried } from "./carry-undo";

const make = () => new Schema({ nodes: { doc: { content: "p+" }, p: { content: "text*", toDOM: () => ["p", 0] }, text: {} } });

/** The part of a view the undo needs. */
function editor(text: string) {
  const schema = make();
  const view = {
    state: EditorState.create({ doc: schema.node("doc", null, [schema.node("p", null, text ? [schema.text(text)] : [])]), plugins: [history()] }),
    dispatch: (tr: Transaction) => void (view.state = view.state.apply(tr)),
  };
  return view as unknown as EditorView & { state: EditorState };
}
const type = (view: EditorView, text: string) => view.dispatch(closeHistory(view.state.tr.insertText(text, view.state.doc.content.size - 1)));

describe("an undo that goes along with its page", () => {
  it("takes back in the new editor what was typed in the old one, one step at a time", () => {
    const old = editor("One");
    type(old, " two");
    type(old, " three");
    const next = editor("One two three");
    expect(takeCarried(next, carryOf(old.state)!)).toBe(true);
    expect(next.state.doc.textContent).toBe("One two three");
    undo(next.state, next.dispatch);
    expect(next.state.doc.textContent).toBe("One two");
    undo(next.state, next.dispatch);
    expect(next.state.doc.textContent).toBe("One");
    expect(undoDepth(next.state)).toBe(0);
    // The old editor is as it was.
    expect(old.state.doc.textContent).toBe("One two three");
  });

  it("is left alone where the page is another by now, or has an undo of its own", () => {
    const old = editor("One");
    type(old, " two");
    const carried = carryOf(old.state)!;
    const other = editor("One 2");
    expect(takeCarried(other, carried)).toBe(false);
    const written = editor("One");
    type(written, " two");
    expect(takeCarried(written, carried)).toBe(false);
    expect(undoDepth(written.state)).toBe(1);
    expect(carryOf(editor("One").state)).toBeNull();
  });
});
