// An answer goes back to the text it was asked about, in a real editor:
// replaced in one step, found again after edits and in a page opened anew,
// and left alone when the text was changed meanwhile.

import { undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { beforeEach, describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../test/editor";
import { editorOfView } from "../../pages/editor/ai/live";
import { foldKeyCtx } from "../../pages/editor/sections/key";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { useChat } from "../store";
import { askSelection } from "./ask";
import { askedOf } from "./asked";
import { insertInPage, placeAsked } from "./place";

const editor = useTestEditor();
const PATH = "library/trip.md";
const BODY = "Pack the tent. Check the **old** poles.\n\nThe tent goes last.\n";
let chat: Scripted;

const live = () => editorOfView(editor.view)!;
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

function select(text: string, end = text) {
  const from = findText(editor.doc, text);
  const { view } = editor;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, findText(editor.doc, end) + end.length)));
}

/** Asks about the selection and has it answered; what the answer is about. */
async function asked(said = "Look at the poles.") {
  expect(await askSelection(live(), { kind: "shorter" })).toBe(true);
  const { active, threads } = useChat.getState();
  chat.emit({ chat: active!, turn: "turn-1", kind: "text", text: said });
  chat.emit({ chat: active!, turn: "turn-1", kind: "done" });
  const answer = threads[active!]!.messages.at(-1)!;
  return askedOf(useChat.getState().threads[active!], answer.id)!;
}

function type(text: string, before: string) {
  const { view } = editor;
  view.dispatch(view.state.tr.insertText(text, findText(editor.doc, before)));
}

beforeEach(async () => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await useWorkspace.getState().connect({ client: new MemoryVault({ [PATH]: `---\nid: trip-1\ntitle: Trip\n---\n${BODY}` }) });
  useWorkspace.setState({ toasts: [] });
  editor.ctx.set(foldKeyCtx.key, useWorkspace.getState().notes.find((n) => n.path === PATH)!.id ?? PATH);
  editor.open(BODY);
});

describe("an answer about selected text", () => {
  it("is asked with the text as its context, in words the person can read", async () => {
    select("Check the ", " poles.");
    await asked();
    const sent = chat.requests.at(-1)!;
    expect(sent.text).toBe("Make this shorter. Answer with the new text only.");
    expect(sent.context.at(-1)).toMatchObject({ kind: "selection", selection: { source: { kind: "page", path: PATH }, text: "Check the **old** poles.", pinned: true } });
  });

  it("takes the text's place in one step, which one undo takes back, and can then be placed again", async () => {
    select("Check the ", " poles.");
    const about = await asked();
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Look at the poles.\n\nThe tent goes last.\n");
    // Another version of the answer takes the place of the first.
    expect(await placeAsked(about, "Mind the poles.", "replace")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Mind the poles.\n\nThe tent goes last.\n");
    undo(editor.view.state, editor.view.dispatch);
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.save()).toBe(BODY);
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Look at the poles.\n\nThe tent goes last.\n");
  });

  it("follows the text through edits around it, also where the same words stand twice", async () => {
    editor.open("The tent.\n\nThe tent.\n");
    const second = editor.doc.child(0).nodeSize + 1;
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, second, second + 9)));
    const about = await asked();
    type("Now: ", "The tent.");
    expect(await placeAsked(about, "A tent.", "replace")).toBe(true);
    expect(editor.save()).toBe("Now: The tent.\n\nA tent.\n");
  });

  it("replaces nothing when the text was changed since, and says so; below it still goes", async () => {
    select("Check the ", " poles.");
    const about = await asked();
    type("very ", "old");
    const now = editor.save();
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(false);
    expect(editor.save()).toBe(now);
    expect(toasts()).toEqual(["The text was changed since, so nothing was replaced"]);
    expect(await placeAsked(about, "Look at the poles.", "below")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Check the very **old** poles.\n\nLook at the poles.\n\nThe tent goes last.\n");
  });

  it("finds the text by its words once the page was closed and opened again, and never guesses between two", async () => {
    select("Check the ", " poles.");
    const about = await asked();
    editor.open(`Before.\n\n${BODY}`);
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(true);
    expect(editor.save()).toBe("Before.\n\nPack the tent. Look at the poles.\n\nThe tent goes last.\n");
    editor.open(`${BODY}\n${BODY}`);
    const twice = editor.save();
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(false);
    expect(editor.save()).toBe(twice);
    expect(toasts().at(-1)).toMatch(/more than once/);
  });

  it("goes nowhere when the page is gone", async () => {
    select("Check the ", " poles.");
    const about = await asked();
    useWorkspace.setState({ notes: [] });
    expect(await placeAsked(about, "Look at the poles.", "replace")).toBe(false);
    expect(editor.save()).toBe(BODY);
  });

  it("does not offer to replace what was only explained", async () => {
    select("Check the ", " poles.");
    await askSelection(live(), { kind: "explain" });
    const { active, threads } = useChat.getState();
    expect(askedOf(threads[active!], threads[active!]!.messages.at(-1)!.id)).toBeNull();
  });
});

describe("any answer", () => {
  it("goes after the block with the cursor, in one step", async () => {
    editor.view.dom.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    editor.caret("Pack the tent.");
    expect(insertInPage(PATH, "One more thing.")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Check the **old** poles.\n\nOne more thing.\n\nThe tent goes last.\n");
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.save()).toBe(BODY);
  });
});
