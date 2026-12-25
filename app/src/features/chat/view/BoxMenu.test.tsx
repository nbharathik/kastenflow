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
const type = (box: HTMLElement, value: string) => act(async () => void fireEvent.change(box, { target: { value } }));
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

  it("puts what an action does in the box, chosen by typing and Enter", async () => {
    const { box } = await show();
    await type(box, "/outli");
    await key(box, "Enter");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(box.value).toBe(BUILT_IN_ACTIONS.find((a) => a.slug === "outline")!.instruction + " ");
    expect(chat.requests).toHaveLength(0);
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
