// Asking for a block: what a model answers is drawn when it can be read, shown
// as text when it cannot, and handed on only when it is taken.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePlugins } from "../../../plugins/registry";
import { FIXTURES_DIR } from "../../../test/fixtures";
import { reloadPanelPrefs, usePanelPrefs } from "../../chat/panel-prefs";
import { cannedBlock, blockReply } from "../../chat/preview/block-reply";
import { useChat } from "../../chat/store";
import { LOCAL, resetChat, scriptedChat, type Scripted } from "../../chat/test-kit";
import { Conversation } from "../../chat/view/Conversation";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { read } from "../model/read";
import type { WidgetHost } from "../view/host";
import { addToPage } from "./add-to-page";
import { outcomeOf } from "./answer";
import { AskBlock } from "./AskBlock";
import { fenceOf } from "./fence";

const COUNTER = "counter: Glasses of water\nvalue: 3\ngoal: 8";
const PAGE: WidgetHost = { place: "page", editable: true, pagePath: "library/day.md", pageBody: () => "", change: () => {}, source: () => "", replace: () => {} };

let chat: Scripted;
const taken = vi.fn();
const closed = vi.fn();

beforeEach(() => {
  localStorage.clear();
  reloadPanelPrefs();
  chat = scriptedChat([LOCAL]);
  resetChat(chat);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  usePlugins.setState({ on: {} });
});

async function open(current?: string) {
  await act(async () => void render(<AskBlock host={PAGE} current={current} page={{ title: "Day", before: "Before.", after: "After." }} onTake={taken} onClose={closed} />));
  return screen.getByRole("dialog");
}
async function wish(words: string) {
  const field = screen.getByRole("textbox", { name: /What should/ });
  fireEvent.change(field, { target: { value: words } });
  await act(async () => fireEvent.submit(field.closest("form")!));
}
const button = (name: string) => screen.queryByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

interface Ask {
  good: string;
  sloppy: string;
  broken: string;
}
const ASKS = join(FIXTURES_DIR, "widgets", "asks");
const asks = readdirSync(ASKS)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => [file.replace(".json", ""), JSON.parse(readFileSync(join(ASKS, file), "utf8")) as Ask] as const);

describe("asking for a block", () => {
  it("asks in the page's words, shows the block, and hands on what is taken", async () => {
    chat.answer = `Here it is:\n\n\`\`\`widget\n${COUNTER}\n\`\`\``;
    await open();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "What should it do?" }));
    await wish("Count my water");
    expect(chat.writes).toEqual([
      { id: expect.any(String), provider: "Local server", model: "local-model", action: "block", instruction: "Count my water", title: "Day", from: ["library/day.md"], selection: "", before: "Before.", after: "After." },
    ]);
    expect(taken).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter", ctrlKey: true });
    expect(taken.mock.calls.map(([source]) => source.trim())).toEqual([COUNTER]);
  });

  it("keeps the whole lines of an answer that was stopped", async () => {
    // The scripted model stops half-way through its text.
    const whole = `${COUNTER}\nmin: 0\nmax: 20\nstep: 1\nunit: glasses\nname: water`;
    chat.answer = `\`\`\`widget\n${whole}\n\`\`\``;
    chat.holdNext();
    await open();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "Count" } });
    await act(async () => void fireEvent.submit(field.closest("form")!));
    // One Escape stops it; the panel stays.
    await act(async () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }));
    await screen.findByText("Stopped: take what was written, or try again.");
    expect(closed).not.toHaveBeenCalled();
    await press("Add to page");
    const source = taken.mock.calls[0]![0] as string;
    expect(whole.startsWith(source.trim())).toBe(true);
    expect(source).toContain("value: 3");
    expect(read(source).problems.filter((p) => p.level === "refuse")).toEqual([]);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(closed).toHaveBeenCalledOnce();
  });

  it("says so when it was stopped before there was anything", async () => {
    chat.answer = "```widget\nco";
    chat.holdNext();
    await open();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "Count" } });
    await act(async () => void fireEvent.submit(field.closest("form")!));
    await press("Stop");
    expect(await screen.findByText("Stopped before there was a block to show.")).toBeTruthy();
    expect(button("Add to page")).toBeNull();
  });

  it("changes a block by asking, and shows the old one until the new one is there", async () => {
    chat.answer = `\`\`\`widget\n${COUNTER.replace("goal: 8", "goal: 10")}\n\`\`\``;
    chat.holdNext();
    await open(COUNTER);
    expect(screen.getByRole("group", { name: "The block now" })).toBeTruthy();
    expect(button("Use this")).toBeNull();
    const field = screen.getByRole("textbox", { name: "What should change?" });
    fireEvent.change(field, { target: { value: "Make the goal 10" } });
    await act(async () => void fireEvent.submit(field.closest("form")!));
    expect(screen.getByRole("group", { name: "The block now" })).toBeTruthy();
    expect(chat.writes[0]).toMatchObject({ instruction: "Make the goal 10", selection: COUNTER });
    await press("Stop");
    await screen.findByRole("button", { name: "Try again" });
    await press("Try again");
    expect(await screen.findByRole("group", { name: "The new block" })).toBeTruthy();
    expect(taken).not.toHaveBeenCalled();
    await press("Use this");
    expect(taken.mock.calls[0]![0]).toContain("goal: 10");
  });

  it("sends the block it made with a further change, and Escape leaves the field first", async () => {
    chat.answer = `\`\`\`widget\n${COUNTER}\n\`\`\``;
    const panel = await open();
    await wish("Count my water");
    await press("Change it…");
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(closed).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "What should change?" })).toBeNull();
    // The keys are still heard in the panel.
    expect(document.activeElement).toBe(panel);
    await press("Change it…");
    await wish("Larger steps");
    expect(chat.writes[1]!.selection.trim()).toBe(COUNTER);
  });

  it("offers to set up a provider when there is none", async () => {
    chat = scriptedChat([]);
    resetChat(chat);
    await open();
    expect(await screen.findByRole("button", { name: "Set up AI" })).toBeTruthy();
  });

  it("sends a wish that needs code on to smart pages, when they are on", async () => {
    chat.answer = "needs code: a game moves by itself";
    usePlugins.setState({ on: { smart: false } });
    await open();
    await wish("Snake");
    expect(screen.getByText(/This needs a small program/)).toBeTruthy();
    expect(button("Add to page")).toBeNull();
    expect(button("Make a smart page")).toBeNull();
    expect(button("Open Plugins")).toBeTruthy();
    await act(async () => usePlugins.setState({ on: { smart: true } }));
    await press("Make a smart page");
    await waitFor(() => expect(chat.requests).toHaveLength(1));
    expect(chat.requests[0]!.text).toContain("Snake");
    expect(chat.requests[0]!.context[0]).toMatchObject({ kind: "note", ref: ["library/day.md"] });
  });
});

describe("answers of models", () => {
  it.each(asks)("%s: a good and a sloppy answer can be taken", async (_, ask) => {
    for (const answer of [ask.good, ask.sloppy]) {
      taken.mockClear();
      chat.answer = answer;
      await open();
      await wish("A block");
      await press("Add to page");
      const source = taken.mock.calls[0]![0] as string;
      expect(read(source).part).not.toBeNull();
      expect(read(source).problems.filter((p) => p.level === "refuse")).toEqual([]);
      cleanup();
    }
  });

  // An answer that broke off in its fence is taken as far as it goes, and says so: one that only lacks its closing line looks the same.
  const cut = asks.filter(([, ask]) => outcomeOf(ask.broken).kind === "widget");
  it.each(cut)("%s: an answer that broke off says so, and holds only what can be drawn", async (_, ask) => {
    chat.answer = ask.broken;
    await open();
    await wish("A block");
    expect(screen.getByText("The answer broke off, so something may be missing at the end.")).toBeTruthy();
    await press("Add to page");
    expect(read(taken.mock.calls[0]![0] as string).problems).toEqual([]);
  });

  it.each(asks.filter((one) => !cut.includes(one)))("%s: a broken answer is shown as text, and the next try says what was wrong", async (_, ask) => {
    chat.answer = ask.broken;
    await open();
    await wish("A block");
    expect(button("Add to page")).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Enter", ctrlKey: true });
    expect(taken).not.toHaveBeenCalled();
    expect(screen.getByLabelText("The answer as text").textContent).toBe(ask.broken.trim());
    await press("Try again");
    expect(chat.writes[1]!.selection).toBe(ask.broken.trim());
    expect(chat.writes[1]!.instruction).toMatch(/^A block\n\n.*could not be read:\n- /);
  });
});

describe("a block in the chat", () => {
  const PATH = "library/day.md";
  const NOTE = "---\ntitle: Day\n---\nFirst line.\n";
  const bodyOf = (text: string) => splitFrontmatter(text).body;
  let vault: MemoryVault;

  async function answered(text: string, end = true) {
    vault = new MemoryVault({ [PATH]: NOTE });
    await useWorkspace.getState().connect({ client: vault });
    useWorkspace.getState().openPath(PATH);
    await useChat.getState().loadProviders();
    const id = useChat.getState().start({ open: true });
    render(<Conversation id={id} variant="dock" page={null} />);
    await act(async () => void (await useChat.getState().send(id, "Count my water")));
    await act(async () => {
      chat.emit({ chat: id, turn: "turn-1", kind: "text", text });
      if (end) chat.emit({ chat: id, turn: "turn-1", kind: "done" });
      await new Promise((done) => setTimeout(done, 50));
    });
    return id;
  }
  const FENCE = `\`\`\`widget\n${COUNTER}\n\`\`\``;

  it("draws it live, and adds exactly its strict fence to the page in front, which Undo takes out", async () => {
    await answered(`Here:\n\n${FENCE}\n`);
    fireEvent.click(await screen.findByRole("button", { name: "Add to page" }));
    await waitFor(async () => expect((await vault.read(PATH)).text).toContain("counter"));
    expect(bodyOf((await vault.read(PATH)).text)).toBe(`First line.\n\n${FENCE}\n`);
    const notice = useWorkspace.getState().toasts.at(-1)!;
    expect(notice.action?.label).toBe("Undo");
    await act(async () => void (await notice.action!.run()));
    expect(bodyOf((await vault.read(PATH)).text)).toBe("First line.\n");
  });

  it("shows it as text when live blocks are off, and says so with the message", async () => {
    usePanelPrefs.getState().set({ liveBlocks: "off" });
    await answered(FENCE);
    expect(chat.requests[0]!.blocks).toBe("off");
    expect(document.querySelector(".kasten-md-code pre")!.textContent).toBe(COUNTER);
    expect(button("Add to page")).toBeNull();
  });

  it("shows one it cannot read as code, with another try on the last answer", async () => {
    await answered("```widget\nno part of any kind here\n```");
    expect(await screen.findByText("This block could not be read.")).toBeTruthy();
    expect(document.querySelector(".kasten-md-code pre")!.textContent).toBe("no part of any kind here");
    expect(button("Add to page")).toBeNull();
    const own = within(document.querySelector<HTMLElement>(".kasten-ask-chat")!);
    await act(async () => fireEvent.click(own.getByRole("button", { name: "Try again" })));
    expect(chat.requests).toHaveLength(2);
  });

  it("grows while it is written, and is offered once it is whole", async () => {
    const id = await answered("```widget\ncounter: Glasses of water\nvalue: 3\ngo", false);
    await waitFor(() => expect(document.querySelector('.kasten-widget[data-kind="counter"]')).toBeTruthy());
    expect(button("Add to page")).toBeNull();
    await act(async () => {
      chat.emit({ chat: id, turn: "turn-1", kind: "text", text: "al: 8\n```\n" });
      chat.emit({ chat: id, turn: "turn-1", kind: "done" });
    });
    expect(await screen.findByRole("button", { name: "Add to page" })).toBeTruthy();
  });

  it("never writes a block that cannot be drawn", async () => {
    await answered("Nothing.");
    expect(await addToPage(PATH, "nonsense")).toBe(false);
    expect((await vault.read(PATH)).text).toBe(NOTE);
  });
});

describe("the preview's blocks", () => {
  it("are all whole, and picked by the wish", () => {
    for (const words of ["a loan calculator", "a packing list", "a chart of my tasks by project", "days until a date", "a tip splitter"]) {
      const outcome = outcomeOf(cannedBlock(words));
      expect(outcome.kind, words).toBe("widget");
      if (outcome.kind === "widget") expect(read(outcome.source).problems, words).toEqual([]);
    }
    expect(outcomeOf(cannedBlock("a snake game")).kind).toBe("code");
    expect(blockReply("make me a tip splitter")).toContain("Tip splitter");
    expect(blockReply("What is this?")).toBeNull();
  });

  it("fences a text with a fence in it so that nothing closes it early", () => {
    expect(fenceOf("text: A\nmore: b\n")).toBe("```widget\ntext: A\nmore: b\n```");
    expect(fenceOf("text: A\n```\nx").split("\n")[0]).toBe("````widget");
  });
});
