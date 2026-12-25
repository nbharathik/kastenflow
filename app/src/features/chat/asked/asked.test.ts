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
import { drafts } from "../message-drafts";
import { useChat } from "../store";
import { askHere, askSelection, CONTINUE, SUMMARIZE } from "./ask";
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

describe("a question asked from the cursor", () => {
  /** Asks, has it answered, and says what the answer is about. */
  async function answered(kind: "continue" | "summarize") {
    expect(await askHere(live(), { kind })).toBe(true);
    const id = useChat.getState().active!;
    const turn = `turn-${chat.requests.length}`;
    chat.emit({ chat: id, turn, kind: "text", text: "New words." });
    chat.emit({ chat: id, turn, kind: "done" });
    const thread = useChat.getState().threads[id]!;
    return askedOf(thread, thread.messages.at(-1)!.id)!;
  }

  it("goes with the page, and its answer goes in where the cursor was, in one step", async () => {
    editor.caret("Pack the tent.", true);
    const about = await answered("summarize");
    expect(chat.requests.at(-1)).toMatchObject({ text: SUMMARIZE, context: [{ kind: "note", ref: [PATH] }] });
    type("Now: ", "The tent goes");
    expect(await placeAsked(about, "New words.", "below")).toBe(true);
    expect(editor.save()).toBe("Pack the tent. Check the **old** poles.\n\nNew words.\n\nNow: The tent goes last.\n");
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.save()).toBe(BODY.replace("The tent goes", "Now: The tent goes"));
  });

  it("goes on from the text before the cursor, which the answer never replaces", async () => {
    editor.caret("Pack the tent.", true);
    const about = await answered("continue");
    const sent = chat.requests.at(-1)!;
    expect(sent.text).toBe(CONTINUE);
    expect(sent.context.at(-1)?.selection?.text).toBe("Pack the tent.");
    expect(about.caret).toBe(true);
    // Text selected later in the same chat is what its own answer is about.
    select("The tent goes last.");
    await askSelection(live(), { kind: "shorter" });
    const thread = useChat.getState().threads[useChat.getState().active!]!;
    expect(askedOf(thread, thread.messages.at(-1)!.id)?.caret).toBeUndefined();
  });

  it("of one's own waits for its words in an empty chat, with what was typed on the way", async () => {
    const { catchTyping } = await import("../focus");
    catchTyping();
    (document.activeElement as HTMLTextAreaElement).value = "write a poem";
    expect(await askHere(live(), { kind: "ask" })).toBe(false);
    const id = useChat.getState().active!;
    expect(chat.requests).toHaveLength(0);
    expect(drafts.get(id)).toBe("write a poem");
  });
});
