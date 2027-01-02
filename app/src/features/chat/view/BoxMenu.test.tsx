// The list over the message box, used from the box: the cursor never leaves it.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { BUILT_IN_ACTIONS } from "../preview/actions";
import { skillBody, skillsForChat } from "../skills";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { Composer } from "./Composer";

const skill = (title: string, props: string) => `---\ntitle: ${title}\ntags: [skill]\nprops:\n${props}---\nWrite it like ${title}.\n`;
const SEED = {
  "library/trip.md": "---\ntitle: Trip plans\n---\nTrain.\n",
  "library/letter.md": skill("Formal letter", "  Kind: skill\n  For: [pages]\n  Status: active\n"),
  "library/half.md": skill("Half done", "  Kind: skill\n  Status: draft\n"),
  "library/me.md": skill("About me", "  Kind: memory\n  Status: active\n"),
};

let chat: Scripted;
async function show(seed: Record<string, string> = SEED) {
  await useWorkspace.getState().connect({ client: new MemoryVault(seed) });
  await useChat.getState().loadProviders();
  const id = useChat.getState().start({ open: true });
  render(<Composer id={id} page={null} />);
  const box = screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
  act(() => box.focus());
  return { id, box };
}
/** The box says where the cursor is a moment after its words: before the next key here, as for a person. */
const type = (box: HTMLElement, value: string) =>
  act(async () => {
    fireEvent.change(box, { target: { value } });
    await new Promise((said) => setTimeout(said));
  });
const key = (box: HTMLElement, name: string) => act(async () => void fireEvent.keyDown(box, { key: name }));
const labels = () => screen.getAllByRole("option").map((o) => o.getAttribute("aria-label"));
const current = (box: HTMLElement) => document.getElementById(box.getAttribute("aria-activedescendant")!)?.getAttribute("aria-label");

beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
});
afterEach(cleanup);

describe("/ in the message box", () => {
  it("lists every action offered in the chat, the skills in use and the chat's own, with the cursor still in the box", async () => {
    const { box } = await show();
    await type(box, "/");
    const list = screen.getByRole("listbox", { name: "What the chat can do" });
    const inChat = BUILT_IN_ACTIONS.filter((a) => a.where.includes("chat")).map((a) => a.title);
    expect(labels()).toEqual([...inChat, "Formal letter", "New chat"]);
    expect(within(list).getByRole("group", { name: "Skills" })).toBeTruthy();
    expect(document.activeElement).toBe(box);
    expect(box.getAttribute("aria-controls")).toBe(list.id);
    expect(current(box)).toBe(inChat[0]);
  });

  it("keeps an action over the box, chosen by typing and Enter, and sends it with the person's words", async () => {
    const outline = BUILT_IN_ACTIONS.find((a) => a.slug === "outline")!;
    const { box } = await show();
    await type(box, "/outli");
    await key(box, "Enter");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box.value).toBe("");
    expect(box.placeholder).toBe("Add your own words, or press Enter to start");
    expect(chat.requests).toHaveLength(0);
    await type(box, "Five points at most");
    await key(box, "Enter");
    expect(chat.requests.map((r) => r.text)).toEqual([`Five points at most\n\n${outline.instruction}`]);
    expect(screen.queryByRole("button", { name: `Remove ${outline.title}` })).toBeNull();
  });

  it("sends an action as it is, shows what it says, and lets it be changed or taken out", async () => {
    const outline = BUILT_IN_ACTIONS.find((a) => a.slug === "outline")!;
    const pick = async (box: HTMLTextAreaElement) => {
      await type(box, "/outli");
      await key(box, "Enter");
    };
    const { box } = await show();
    await pick(box);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: `Remove ${outline.title}` })));
    await key(box, "Enter");
    expect(chat.requests).toHaveLength(0);
    await pick(box);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: `What “${outline.title}” tells the AI` })));
    expect(screen.getByText(outline.instruction)).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Change these words" })));
    expect(box.value.trim()).toBe(outline.instruction);
    await type(box, "");
    await pick(box);
    await key(box, "Enter");
    expect(chat.requests.map((r) => r.text)).toEqual([outline.instruction]);
  });

  it("walks with the arrows, round the ends, and picks with Tab or the mouse", async () => {
    const { id, box } = await show();
    await type(box, "/");
    await key(box, "ArrowUp");
    expect(current(box)).toBe("New chat");
    await key(box, "ArrowUp");
    expect(current(box)).toBe("Formal letter");
    await key(box, "Tab");
    expect(box.value).toBe("Use the skill “Formal letter”. ");
    expect(useChat.getState().threads[id]!.context.map((c) => c.label)).toEqual(["Formal letter"]);
    await type(box, "/clear");
    await act(async () => void fireEvent.click(screen.getByRole("option", { name: "Clear context" })));
    expect(useChat.getState().threads[id]!.context).toEqual([]);
    expect(box.value).toBe("");
  });

  it("goes away with Escape and stays away for that word; the rest of the window does not see the key", async () => {
    const { box } = await show();
    const outside = vi.fn();
    document.addEventListener("keydown", outside);
    await type(box, "/");
    await key(box, "Escape");
    document.removeEventListener("keydown", outside);
    expect(outside).not.toHaveBeenCalled();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box.value).toBe("/");
    await type(box, "/ou");
    expect(screen.queryByRole("listbox")).toBeNull();
    await type(box, "");
    await type(box, "/ou");
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("does not come back when the cursor is looked at in the very press that put it away", async () => {
    const { box } = await show();
    // The box has just got the cursor, so the next key is a look at it too.
    const pressed = async (name: string) => {
      fireEvent.focusIn(box);
      await key(box, name);
    };
    await type(box, "/");
    await pressed("Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    await type(box, "");
    await type(box, "/outli");
    await pressed("Enter");
    expect(screen.queryByRole("listbox")).toBeNull();
    await key(box, "Enter");
    expect(chat.requests).toHaveLength(1);
  });

  it("lets a line that matches nothing be sent", async () => {
    const { box } = await show();
    await type(box, "/zzz");
    expect(screen.queryByRole("listbox")).toBeNull();
    await key(box, "Enter");
    expect(chat.requests.map((r) => r.text)).toEqual(["/zzz"]);
  });
});

describe("@ and [[ in the message box", () => {
  it("add a page as a chip and take the typed word away", async () => {
    const { id, box } = await show();
    await type(box, "Sum up @tri");
    expect(screen.getByRole("listbox", { name: "Add to the message" })).toBeTruthy();
    await key(box, "Enter");
    expect(useChat.getState().threads[id]!.context.map((c) => c.label)).toEqual(["Trip plans"]);
    expect(box.value).toBe("Sum up ");
    await type(box, "Sum up [[formal");
    await key(box, "Enter");
    expect(useChat.getState().threads[id]!.context.map((c) => c.label)).toEqual(["Trip plans", "Formal letter"]);
    // An e-mail address is not a mention.
    await type(box, "Mail me@");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("the skills the chat offers", () => {
  it("are the ones in use, without what to remember about the person", async () => {
    await show();
    expect(await skillsForChat()).toEqual([{ path: "library/letter.md", title: "Formal letter", hint: "pages" }]);
    expect(await skillBody("library/letter.md")).toContain("Write it like Formal letter.");
  });

  it("are none where skills were never set up", async () => {
    await show({ "library/trip.md": "Train.\n" });
    expect(await skillsForChat()).toEqual([]);
  });
});
