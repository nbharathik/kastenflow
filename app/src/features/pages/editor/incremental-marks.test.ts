// The citation chips and the page-link marks follow an edit by looking again
// only at the blocks it touched. What they hold afterwards must be what a look
// at the whole page would find, and a caret that moves between words must not
// make the citation chips draw again. The same goes for the matches of a search,
// an agent's marks, the first divider and the numbers of lists.

import { EditorState, TextSelection, type Transaction } from "@milkdown/kit/prose/state";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import type { AgentMark } from "../../../lib/vault/types";
import { setAgentMarks } from "./blocks/agent-marks";
import { aloneMarks, aloneMarksOf } from "./blocks/alone";
import { orderPlugin, ordered } from "./blocks/list-order";
import { citeState } from "./cite/decorate";
import { scanDoc } from "./cite/doc-groups";
import { findMatches, findState, setQuery } from "./find/find";
import type { LinkProvider } from "./links";
import { firstDividerOf } from "./sections/api";
import { firstDivider } from "./sections/model";

const links: LinkProvider = { pages: () => [{ title: "Trip plan" }], open: vi.fn() };
const editor = useTestEditor({ links });

const BODY = "First [@alpha2020] line.\n\n[[Trip plan]]\n\n- a list with [@beta2021]\n\nPlain words.\n\n[A site](https://example.com)\n\nLast [see @gamma2022, p. 4].\n";

const sameGroups = () => {
  const held = citeState(editor.view.state)!.groups;
  expect(held).toEqual(scanDoc(editor.doc));
  return held;
};
const sameMarks = () => {
  const held = aloneMarksOf(editor.view.state)!.find().map((d) => [d.from, d.to]);
  expect(held).toEqual(aloneMarks(editor.doc).find().map((d) => [d.from, d.to]));
  return held;
};

describe("citation groups and page-link marks after an edit", () => {
  it("equal what a look at the whole page finds, after typing, deleting and joining blocks", () => {
    editor.open(BODY);
    expect(sameGroups()).toHaveLength(3);
    expect(sameMarks()).toHaveLength(2);

    // Typing before a citation moves it along; typing into one rewrites it.
    editor.caret("First", true);
    editor.type(" and more");
    sameGroups();
    editor.caret("alpha", true);
    editor.type("X");
    expect(sameGroups()[0]!.source).toBe("[@alphaX2020]");
    sameMarks();

    // Words joining a page link end its block mark; taking them out brings it back.
    const { view } = editor;
    const link = view.state.doc.child(1);
    expect(link.type.name).toBe("paragraph");
    const at = view.state.doc.child(0).nodeSize + link.nodeSize - 1;
    view.dispatch(view.state.tr.insertText(" tail", at));
    expect(sameMarks()).toHaveLength(1);
    view.dispatch(view.state.tr.delete(at, at + " tail".length));
    expect(sameMarks()).toHaveLength(2);

    // A block taken out takes its citation and its mark with it.
    view.dispatch(view.state.tr.delete(0, view.state.doc.child(0).nodeSize));
    expect(sameGroups()).toHaveLength(2);
    sameMarks();
  });

  it("draws the chips again only when the caret goes into or out of a citation", () => {
    editor.open(BODY);
    const { view } = editor;
    const before = citeState(view.state)!.decorations;
    // Between the words of a plain paragraph: nothing to draw again.
    editor.caret("Plain", true);
    expect(citeState(view.state)!.decorations).toBe(before);
    editor.caret("words", true);
    // Into a citation: its words show.
    editor.caret("alpha", true);
    const inside = citeState(view.state)!.decorations;
    expect(inside).not.toBe(before);
    // Moving inside the same citation keeps what is drawn.
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.from + 1)));
    expect(citeState(view.state)!.decorations).toBe(inside);
    // Out again.
    editor.caret("Plain", true);
    expect(citeState(view.state)!.decorations).not.toBe(inside);
  });
});

/** The edits a person makes, each on the page as the one before left it. */
const EDITS: ((state: EditorState, at: (text: string) => number) => Transaction)[] = [
  (s, at) => s.tr.insertText("x", at("First")),
  (s, at) => s.tr.insertText(" tent ", at("words")),
  (s, at) => s.tr.split(at("words")),
  (s, at) => s.tr.setSelection(TextSelection.create(s.doc, at("alpha"))),
  (s, at) => s.tr.insertText("Y", at("alpha")),
  // Typed far from the citation the caret is in, which leaves it with the same step.
  (s, at) => { const tr = s.tr.insertText("tent", at("Last")); return tr.setSelection(TextSelection.create(tr.doc, at("Last") + 2)); },
  (s, at) => s.tr.setSelection(TextSelection.create(s.doc, at("beta"), at("gamma"))),
  (s, at) => s.tr.setSelection(TextSelection.create(s.doc, at("Middle"))),
  (s, at) => s.tr.delete(at("Middle") - 1, at("Middle") + 5),
  (s, at) => s.tr.join(s.doc.resolve(at("Last")).before(1)),
  (s) => s.tr.delete(0, s.doc.child(0).nodeSize),
  (s) => s.tr.insert(0, s.doc.child(1)),
];

const PAGE = "First tent [@alpha2020][@delta2023] line.\n\nPlain words, a tent.\n\n- a list with [@beta2021]\n- a tent\n\nMiddle tent.\n\nTent before.\n\nLast tent [see @gamma2022, p. 4].\n\n---\n\nAfter it, a tent.\n";

/** Makes each edit, and calls `check` after it. */
function throughEdits(check: () => void) {
  for (const edit of EDITS) {
    const { view } = editor;
    const at = (text: string) => {
      let found = -1;
      view.state.doc.descendants((node, pos) => void (found < 0 && node.isText && node.text!.includes(text) && (found = pos + node.text!.indexOf(text))));
      expect(found, text).toBeGreaterThan(0);
      return found;
    };
    view.dispatch(edit(view.state, at));
    check();
  }
}

type Drawn = { from: number; to: number; spec: { key?: string }; type: { attrs?: { class?: string } } };
const drawn = (marks: readonly unknown[]) => (marks as Drawn[]).map((d) => `${d.from}-${d.to} ${d.spec.key ?? d.type.attrs?.class}`).sort();

describe("what is drawn, moved along with each edit, equals what is drawn from nothing", () => {
  it("for citation chips", () => {
    editor.open(PAGE);
    throughEdits(() => {
      const { state } = editor.view;
      const fresh = EditorState.create({ doc: state.doc, selection: state.selection, plugins: state.plugins });
      expect(drawn(citeState(state)!.decorations.find())).toEqual(drawn(citeState(fresh)!.decorations.find()));
    });
  });

  it("for the matches of a search and the current one", () => {
    editor.open(PAGE);
    setQuery(editor.view, "tent");
    throughEdits(() => {
      const { matches, index, decorations } = findState(editor.view.state);
      expect(matches).toEqual(findMatches(editor.doc, "tent"));
      expect(matches.length).toBeGreaterThan(5);
      expect(drawn(decorations.find())).toEqual(matches.map((m, i) => `${m.from}-${m.to} kasten-find-match${i === index ? " is-current" : ""}`).sort());
    });
  });

  it("for an agent's marks", () => {
    editor.open(PAGE);
    const { view } = editor;
    // A line for each block; the first, the list and the block after it are the agent's.
    const blocks = Array.from({ length: editor.doc.childCount }, (_, i) => ({ start: i, end: i + 1, nodes: [editor.doc.child(i)] }));
    const marks: AgentMark[] = [
      { start: 0, end: 1, session: "S1", client: "claude-code", commit: "c1", time: 1 },
      { start: 2, end: 4, session: "S1", client: "claude-code", commit: "c2", time: 2 },
    ];
    const shown = () => [...view.dom.children].map((el) => [el.classList.contains("kasten-agent-block"), el.classList.contains("kasten-agent-anchor"), el.textContent]);
    setAgentMarks(view, { blocks, marks });
    expect(shown().filter(([marked]) => marked).length).toBeGreaterThan(2);
    throughEdits(() => {
      const held = shown();
      setAgentMarks(view, { marks });
      expect(held).toEqual(shown());
    });
  });

  it("for the first divider", () => {
    editor.open(PAGE);
    expect(firstDividerOf(editor.view.state)).not.toBeNull();
    throughEdits(() => expect(firstDividerOf(editor.view.state)).toBe(firstDivider(editor.doc)));
  });
});

describe("the numbers of a list", () => {
  it("are put right by the next edit, wherever the list was changed", () => {
    editor.open("1. one\n2. two\n3. three\n\nWords.\n\n5. five\n6. six\n");
    const own = orderPlugin();
    const { doc } = editor;
    let state = EditorState.create({ doc, plugins: [own] });
    const labels = () => {
      const found: string[] = [];
      state.doc.descendants((node) => void (node.type.name === "list_item" && found.push(node.attrs.label as string)));
      return found.join(" ");
    };
    const whole = () => ordered(state, { from: 0, to: state.doc.content.size });
    expect(labels()).toBe("1. 2. 3. 5. 6.");

    // The first item taken out: those after it count again, the other list keeps its numbers.
    state = state.apply(state.tr.delete(1, 1 + state.doc.child(0).child(0).nodeSize));
    expect(labels()).toBe("1. 2. 5. 6.");
    expect(whole()).toBeNull();

    // A paste is left as it came, and put right with the next key, typed somewhere else.
    state = state.apply(state.tr.delete(1, 1 + state.doc.child(0).child(0).nodeSize).setMeta("paste", true));
    expect(labels()).toBe("2. 5. 6.");
    state = state.apply(state.tr.insertText("x", state.doc.child(0).nodeSize + 1));
    expect(labels()).toBe("1. 5. 6.");
    expect(whole()).toBeNull();

    // Items left in a list of bullets make it a numbered one.
    const { bullet_list: bullets } = state.schema.nodes;
    state = state.apply(state.tr.setNodeMarkup(0, bullets!, { spread: false }));
    expect(state.doc.child(0).type.name).toBe("ordered_list");
    expect(whole()).toBeNull();
  });
});
