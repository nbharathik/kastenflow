// The AI panels beside the pages: one for each page with its own chat and its own Stop, and every change they
// make going through the chat's own review.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useAgentMode } from "../../agents/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import AiPanels from "./AiPanels";
import { forgetPageThreads } from "./page-thread";
import { closeAiPanel, openAiPanel, usePanels } from "./state";

const NOTES = [
  { path: "library/plan.md", id: "n-plan", title: "Plan", kind: "page" },
  { path: "library/notes.md", id: "n-notes", title: "Notes", kind: "page" },
  { path: "library/ideas.md", id: "n-ideas", title: "Ideas", kind: "page" },
] as never[];
const PLAN = { path: "library/plan.md", id: "n-plan" };
const NOTE = { path: "library/notes.md", id: "n-notes" };
const IDEAS = { path: "library/ideas.md", id: "n-ideas" };

let chat: Scripted;
const store = () => useChat.getState();

beforeEach(async () => {
  localStorage.clear();
  forgetPageThreads();
  usePanels.setState({ list: [] });
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await useWorkspace.getState().connect({ client: new MemoryVault({}) });
  useWorkspace.setState({ notes: NOTES, toasts: [] });
  await store().loadProviders();
});
afterEach(cleanup);

const panel = (title: string) => screen.findByRole("region", { name: `AI panel for ${title}` });

async function ask(region: HTMLElement, text: string) {
  const box = await within(region).findByRole("textbox", { name: "Message" });
  fireEvent.change(box, { target: { value: text } });
  await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
}

/** The thread whose first chip is the page `path`. */
const threadOf = (path: string) => Object.values(store().threads).find((t) => t.context.some((c) => c.ref[0] === path))!;

describe("the panels", () => {
  it("draw nothing while none is open", () => {
    const { container } = render(<AiPanels />);
    expect(container.querySelector(".kasten-ai-panels")).toBeNull();
  });

  it("show one panel for each page that has one, named by the page", async () => {
    render(<AiPanels />);
    act(() => {
      openAiPanel(PLAN);
      openAiPanel(NOTE);
    });
    await panel("Plan");
    await panel("Notes");
    expect(screen.getByRole("complementary", { name: "AI panels" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "AI panel for Ideas" })).toBeNull();
  });

  it("start each on its page alone: the page is the context, and it is a new chat for each", async () => {
    render(<AiPanels />);
    act(() => {
      openAiPanel(PLAN);
      openAiPanel(NOTE);
    });
    const plan = await panel("Plan");
    const notes = await panel("Notes");
    await waitFor(() => expect(within(plan).getByRole("group", { name: "Context" }).textContent).toContain("Plan"));
    expect(within(notes).getByRole("group", { name: "Context" }).textContent).toContain("Notes");
    expect(within(notes).getByRole("group", { name: "Context" }).textContent).not.toContain("Plan");
    await ask(plan, "Tighten this");
    expect(chat.requests).toHaveLength(1);
    expect(chat.requests[0]!.context).toEqual([{ kind: "note", label: "Plan", ref: ["library/plan.md"] }]);
    // Nothing the dock shows was touched.
    expect(store().active).toBeNull();
  });

  it("have their own thread and their own Stop: stopping one leaves the other working", async () => {
    render(<AiPanels />);
    act(() => {
      openAiPanel(PLAN);
      openAiPanel(NOTE);
    });
    const plan = await panel("Plan");
    const notes = await panel("Notes");
    await ask(plan, "First task");
    await ask(notes, "Second task");
    const a = threadOf("library/plan.md").id;
    const b = threadOf("library/notes.md").id;
    expect(a).not.toBe(b);
    expect(store().threads[a]!.streaming).toBe(true);
    expect(store().threads[b]!.streaming).toBe(true);
    const stopA = within(plan).getByRole("button", { name: "Stop" });
    expect(within(notes).getByRole("button", { name: "Stop" })).not.toBe(stopA);
    await act(async () => fireEvent.click(stopA));
    expect(chat.stops).toEqual([a]);
    expect(store().threads[b]!.streaming).toBe(true);
    expect(store().threads[b]!.stopping).toBe(false);
  });

  it("take the keyboard when asked for again: the message box of that panel is focused", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    act(() => void openAiPanel(NOTE));
    const plan = await panel("Plan");
    const notes = await panel("Notes");
    const planBox = await within(plan).findByRole("textbox", { name: "Message" });
    const notesBox = await within(notes).findByRole("textbox", { name: "Message" });
    act(() => void openAiPanel(PLAN));
    await waitFor(() => expect(document.activeElement).toBe(planBox));
    act(() => void openAiPanel(NOTE));
    await waitFor(() => expect(document.activeElement).toBe(notesBox));
  });

  it("have no Follow active page switch: a panel stays on its own page", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await within(plan).findByRole("textbox", { name: "Message" });
    expect(within(plan).queryByRole("menuitemcheckbox", { name: "Follow the page in front" })).toBeNull();
  });
});

describe("folding and closing", () => {
  it("folds a panel to its header: the messages go, the chat stays, and a working chat keeps its Stop", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await ask(plan, "Long task");
    const id = threadOf("library/plan.md").id;
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Fold" })));
    expect(within(plan).queryByRole("textbox", { name: "Message" })).toBeNull();
    expect(within(plan).queryByRole("log", { name: "Messages" })).toBeNull();
    expect(store().threads[id]!.messages).toHaveLength(2);
    expect(within(plan).getByRole("status").textContent).toContain("Working");
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Stop" })));
    expect(chat.stops).toEqual([id]);
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Unfold" })));
    expect(await within(plan).findByRole("textbox", { name: "Message" })).toBeTruthy();
  });

  it("closes the panel but keeps the thread, tied to the page: opening it again brings the same chat back", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await ask(plan, "Remember me");
    const id = threadOf("library/plan.md").id;
    await act(async () => chat.emit({ chat: id, turn: "turn-1", kind: "done" }));
    await expect.poll(() => chat.ties[id]).toMatchObject({ kind: "page", path: "library/plan.md" });
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Close the AI panel" })));
    expect(screen.queryByRole("region", { name: "AI panel for Plan" })).toBeNull();
    expect(usePanels.getState().list).toEqual([]);
    expect(store().threads[id]!.messages).toHaveLength(2);
    act(() => void openAiPanel(PLAN));
    const again = await panel("Plan");
    expect(await within(again).findByText("Remember me")).toBeTruthy();
    expect(Object.keys(store().threads)).toEqual([id]);
  });

  it("goes when the last one closes, and the host draws nothing", async () => {
    const view = render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    await panel("Plan");
    act(() => closeAiPanel("n-plan"));
    expect(view.container.querySelector(".kasten-ai-panels")).toBeNull();
  });
});

describe("what a panel changes goes through the chat's review", () => {
  it("holds a panel's changes as staged changes: Apply writes that chat's alone", async () => {
    render(<AiPanels />);
    act(() => {
      openAiPanel(PLAN);
      openAiPanel(NOTE);
    });
    const plan = await panel("Plan");
    const notes = await panel("Notes");
    await ask(plan, "Rewrite the intro");
    await ask(notes, "Tidy this");
    const a = threadOf("library/plan.md").id;
    const b = threadOf("library/notes.md").id;
    // The request asks for the default: nothing written until the person says yes.
    expect(chat.requests.map((r) => r.writes)).toEqual([undefined, undefined]);
    await act(async () => {
      chat.emit({ chat: a, turn: "turn-1", kind: "toolResult", result: { id: "k1", ok: true, summary: "Replaced the intro", paths: ["library/plan.md"], staged: true } });
      chat.emit({ chat: a, turn: "turn-1", kind: "changes", changes: { id: "set-1", count: 2, paths: ["library/plan.md"] } });
      chat.emit({ chat: a, turn: "turn-1", kind: "done" });
    });
    expect(await within(plan).findByText("2 changes to review")).toBeTruthy();
    // The other panel has nothing to review.
    expect(within(notes).queryByText(/to review/)).toBeNull();
    chat.applyResult = { status: "applied", commit: "c0ffee", paths: ["library/plan.md"] };
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Apply" })));
    expect(chat.applied).toEqual([a]);
    expect(store().threads[a]!.changes).toBeUndefined();
    expect(store().threads[b]!.changes).toBeUndefined();
  });

  it("offers the chat's own write choices, and says when Review everything holds the changes", async () => {
    const vault = new MemoryVault({});
    await vault.setAgentPolicy({ mode: "review", until: null, projects: {} });
    useAgentMode.setState({ view: null, box: "hour", error: null });
    await useWorkspace.getState().connect({ client: vault });
    useWorkspace.setState({ notes: NOTES });
    await useAgentMode.getState().load();
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await act(async () => fireEvent.click(await within(plan).findByRole("button", { name: /^Model: .* Review everything$/ })));
    const panelOfModel = screen.getByRole("dialog", { name: "Provider and model" });
    expect(within(panelOfModel).getByText(/Review everything is on, so changes wait/)).toBeTruthy();
    expect(within(within(panelOfModel).getByRole("radiogroup", { name: "Changes" })).getAllByRole("radio").map((i) => i.getAttribute("aria-label"))).toEqual(["Ask first", "Apply directly", "Auto", "Look only"]);
  });

  it("takes back a whole answer: the options menu offers to undo what the chat changed", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await ask(plan, "Fix the typos");
    const id = threadOf("library/plan.md").id;
    await act(async () => chat.emit({ chat: id, turn: "turn-1", kind: "done" }));
    // The thread's session wrote to the vault (what the tool results of a direct write set).
    act(() => useChat.setState((s) => ({ threads: { ...s.threads, [id]: { ...s.threads[id]!, changed: true, session: "session-1" } } })));
    await act(async () => fireEvent.click(within(plan).getByRole("button", { name: "Chat options" })));
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: /Undo this chat's changes/ })).toBeTruthy();
  });
});

describe("a block asked about", () => {
  it("is context for that page's panel, shown as a chip and sent with the question", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN, { text: "The launch is in May.", heading: "Dates" }));
    const plan = await panel("Plan");
    await waitFor(() => expect(within(plan).getByRole("group", { name: "Context" }).textContent).toContain("The launch is in May."));
    await ask(plan, "Say this better");
    expect(chat.requests[0]!.context.map((c) => c.kind)).toEqual(["note", "selection"]);
    expect(chat.requests[0]!.context[1]!.selection).toMatchObject({ text: "The launch is in May.", heading: "Dates", source: { kind: "page", path: "library/plan.md" } });
  });

  it("is added again for a second block, to the same panel", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN, { text: "First block" }));
    const plan = await panel("Plan");
    await waitFor(() => expect(within(plan).getByRole("group", { name: "Context" }).textContent).toContain("First block"));
    act(() => void openAiPanel(PLAN, { text: "Second block" }));
    await waitFor(() => expect(within(plan).getByRole("group", { name: "Context" }).textContent).toContain("Second block"));
    expect(within(plan).getByRole("group", { name: "Context" }).textContent).toContain("First block");
    expect(Object.keys(store().threads)).toHaveLength(1);
  });
});

describe("a chat that goes while its panel is open, and a page that is renamed", () => {
  it("is not left blank when the chat is discarded elsewhere: the panel takes a fresh chat for the page", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await within(plan).findByRole("textbox", { name: "Message" });
    const first = Object.keys(store().threads)[0]!;
    await act(async () => void (await store().discard(first)));
    expect(store().threads[first]).toBeUndefined();
    // A box to write in again, on a chat of its own for the page.
    expect(await within(plan).findByRole("textbox", { name: "Message" })).toBeTruthy();
    const now = Object.keys(store().threads);
    expect(now).toHaveLength(1);
    expect(now[0]).not.toBe(first);
    expect(store().threads[now[0]!]!.context.some((c) => c.ref[0] === "library/plan.md")).toBe(true);
  });

  it("is tied to the page where it is now when the page was renamed or moved: the panel's own path is the old one", async () => {
    // The page has moved (same id, new path) while the panel entry still holds the old path.
    useWorkspace.setState({ notes: [{ path: "library/plan-v2.md", id: "n-plan", title: "Plan", kind: "page" }, ...NOTES.slice(1)] as never[] });
    render(<AiPanels />);
    act(() => void openAiPanel(PLAN));
    const plan = await panel("Plan");
    await ask(plan, "Tighten this");
    const id = Object.keys(store().threads)[0]!;
    await act(async () => chat.emit({ chat: id, turn: "turn-1", kind: "done" }));
    await expect.poll(() => chat.ties[id]).toMatchObject({ kind: "page", path: "library/plan-v2.md" });
  });
});

describe("the keyboard", () => {
  it("goes back to where it was before the panel had it, once the panel is closed", async () => {
    render(
      <>
        <button type="button">In the page</button>
        <AiPanels />
      </>,
    );
    const page = screen.getByRole("button", { name: "In the page" });
    page.focus();
    act(() => void openAiPanel(PLAN));
    const close = within(await panel("Plan")).getByRole("button", { name: "Close the AI panel" });
    close.focus();
    await act(async () => fireEvent.click(close));
    await expect.poll(() => document.activeElement).toBe(page);
  });
});

describe("a page that went", () => {
  it("is said, with a way to close the panel", async () => {
    render(<AiPanels />);
    act(() => void openAiPanel(IDEAS));
    await panel("Ideas");
    act(() => useWorkspace.setState({ notes: NOTES.slice(0, 2) }));
    expect(await screen.findByText("This page is no longer here.")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Close the AI panel" })));
    expect(usePanels.getState().list).toEqual([]);
  });
});
