// "Ask AI" on selected text opens its menu; what is picked goes to the chat
// with the text, and the languages start with the one used last.

import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import type { SkillChoice } from "../../../chat/asked/ask";
import { openAskMenu } from "./ask-menu";

const chat = vi.hoisted(() => ({ askSelection: vi.fn(async () => true), skillChoices: vi.fn(async (): Promise<SkillChoice[]> => []) }));
vi.mock("../../../chat/asked/ask", () => chat);

const editor = useTestEditor();
const labels = (menu: Element | undefined) => [...(menu?.querySelectorAll('[role="menuitem"] .kasten-menu-label') ?? [])].map((el) => el.textContent);
const menus = () => [...document.querySelectorAll(".kasten-menu")];
const item = (key: string) => document.querySelector<HTMLElement>(`.kasten-menu [data-key="${key}"]`)!;
const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

/** Opens the menu and waits for its own read of the chat: a stand-in module is lost when it is imported twice at once. */
async function opened() {
  chat.skillChoices.mockClear();
  openAskMenu(editor.view);
  await vi.waitFor(() => expect(chat.skillChoices).toHaveBeenCalled());
}

beforeEach(() => {
  localStorage.clear();
  chat.askSelection.mockClear();
  editor.open("Pack the tent.\n");
  const from = findText(editor.doc, "Pack");
  editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, from, from + 4)));
});
afterEach(() => menus().forEach((menu) => menu.remove()));

describe("the Ask AI menu", () => {
  it("lists what is asked most, and no skills when there are none", () => {
    openAskMenu(editor.view);
    expect(labels(menus()[0])).toEqual(["Make it shorter", "Make it clearer", "Fix spelling and grammar", "Turn into a list", "Translate to…", "Explain", "Find related notes", "Ask something else…"]);
  });

  it("asks what was picked, by mouse or keyboard", async () => {
    await opened();
    item("shorter").click();
    await vi.waitFor(() => expect(chat.askSelection).toHaveBeenCalledWith(expect.objectContaining({ view: editor.view }), { kind: "shorter" }));
    expect(menus()).toHaveLength(0);
    await opened();
    press("ArrowDown");
    press("Enter");
    await vi.waitFor(() => expect(chat.askSelection).toHaveBeenLastCalledWith(expect.anything(), { kind: "clearer" }));
  });

  it("puts the language used last first", async () => {
    await opened();
    item("translate").click();
    item("Tamil").click();
    await vi.waitFor(() => expect(chat.askSelection).toHaveBeenLastCalledWith(expect.anything(), { kind: "translate", language: "Tamil" }));
    menus().forEach((menu) => menu.remove());
    await opened();
    item("translate").click();
    expect(labels(menus().at(-1)).slice(0, 2)).toEqual(["Tamil", "English"]);
  });

  it("offers the skills there are", async () => {
    chat.skillChoices.mockResolvedValue([{ path: "library/tone.md", title: "Tone", hint: "" }]);
    openAskMenu(editor.view);
    await vi.waitFor(() => expect(labels(menus()[0])).toContain("Use a skill"));
  });

  it("offers the AI actions that work on a text", async () => {
    openAskMenu(editor.view);
    await vi.waitFor(() => expect(labels(menus()[0])).toContain("AI actions"));
    item("action").click();
    expect(labels(menus().at(-1))).toEqual(["Outline", "Extract action items", "Lay out this page", "Make a smart page from this"]);
    item("outline").click();
    await vi.waitFor(() => expect(chat.askSelection).toHaveBeenLastCalledWith(expect.anything(), { kind: "action", action: expect.objectContaining({ slug: "outline" }) }));
  });

  it("does not open with nothing selected", () => {
    editor.caret("Pack");
    openAskMenu(editor.view);
    expect(menus()).toHaveLength(0);
  });
});
