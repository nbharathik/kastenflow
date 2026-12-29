// The view with the preview's stand-in for the clock and the agents: the
// list, making one without seeing a file, turning it on, and its results.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREVIEW_PROVIDER } from "../chat/preview/fake-chat";
import { resetChat, scriptedChat } from "../chat/test-kit";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { AutomationsView } from "./AutomationsView";
import { useAutomationRequests } from "./requests";
import type { Draft } from "./types";
import { useAutomationStore } from "./useAutomations";
import { Waiting } from "./Waiting";

const SEED = {
  "library/a.md": "---\nid: 01A\ntitle: Alpha\ntags: [paper]\n---\nAlpha body.\n",
  "projects/reading/_project.md": "---\nid: 01P\ntitle: Reading\ntype: project\n---\n",
};
const WEEK = "automations/weekly-review.md";

let vault: MemoryVault;
const toast = vi.fn();
const go = vi.fn();

async function show(path?: string) {
  useWorkspace.setState({ client: vault, notes: await vault.list(), toast, go });
  return render(<AutomationsView path={path} />);
}
const row = async (name: string) => (await screen.findByText(name, { selector: ".ui-row-title" })).closest<HTMLElement>("[data-row]")!;
const button = (name: string | RegExp, within_: HTMLElement = document.body) => within(within_).getByRole("button", { name });
const pickFromMenu = (name: string) => fireEvent.click(screen.getByRole("menuitem", { name }));

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault({ ...SEED });
  useAutomationStore.setState({ list: null, error: null, client: null });
  useAutomationRequests.setState({ making: false });
  toast.mockClear();
  go.mockClear();
});
afterEach(cleanup);

describe("the list", () => {
  it("says what each does, whether it is on, how it went and what waits", async () => {
    await show();
    const week = await row("Weekly review");
    expect(week.textContent).toContain("Every Friday at 16:00: gather your week and propose a review page.");
    expect(week.textContent).toContain("1 waits for you");
    expect(within(week).getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect((await row("Sort the inbox")).textContent).toContain("Failed, ");
    const reading = await row("Reading list");
    expect(reading.textContent).toContain(", without asking you.");
    expect(within(reading).getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("shows why a file cannot be read, and offers to look at one that changed", async () => {
    const [first, second] = await vault.automations();
    vi.spyOn(vault, "automations").mockResolvedValue([
      { ...first!, title: "Broken", draft: null, problem: "“25:00” is not a time of day" },
      { ...second!, title: "Edited", on: true, changed: true },
    ]);
    await show();
    const broken = await row("Broken");
    expect(broken.textContent).toContain("“25:00” is not a time of day");
    expect(within(broken).queryByRole("switch")).toBeNull();
    const edited = await row("Edited");
    expect(within(edited).getByRole("switch").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(button("Look and turn on", edited));
    expect((await screen.findByRole("dialog")).textContent).toContain("Its file changed since you turned it on.");
  });

  it("is driven by the keyboard: Space switches off, C makes a new one, Del moves to the trash", async () => {
    await show();
    await row("Weekly review");
    const list = screen.getByRole("grid", { name: "Automations" });
    act(() => list.focus());
    // Reading list, Sort the inbox, Weekly review.
    fireEvent.keyDown(list, { key: "End" });
    fireEvent.keyDown(list, { key: " " });
    await waitFor(async () => expect((await vault.automations()).find((a) => a.path === WEEK)!.on).toBe(false));
    fireEvent.keyDown(list, { key: "Enter" });
    expect(go).toHaveBeenLastCalledWith({ view: "automations", path: WEEK }, "here");
    fireEvent.keyDown(list, { key: "Delete" });
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Moved “Weekly review” to the trash", expect.objectContaining({ label: "Undo" })));
    fireEvent.keyDown(list, { key: "c" });
    expect(await screen.findByRole("dialog", { name: "New automation" })).toBeTruthy();
  });

  it("offers the starters while there are none, and opens one filled in", async () => {
    vi.spyOn(vault, "automations").mockResolvedValue([]);
    await show();
    const starters = await screen.findByRole("list", { name: "What to start from" });
    expect(within(starters).getAllByRole("button")).toHaveLength(6);
    fireEvent.click(button(/Projects that sleep/, starters));
    const dialog = await screen.findByRole("dialog");
    expect((within(dialog).getByLabelText("Name") as HTMLInputElement).value).toBe("Projects that sleep");
    expect(dialog.textContent).toContain("Every Monday at 09:00: find the projects that sleep and propose a list for the journal.");
  });
});

describe("making one", () => {
  it("makes “when a note gets #read-later, move it to Reading and add a journal line” without seeing a file", async () => {
    const save = vi.spyOn(vault, "automationSave");
    useAutomationRequests.setState({ making: true });
    await show();
    fireEvent.click(await screen.findByRole("button", { name: /Your own/ }));
    const editor = await screen.findByRole("dialog", { name: "New automation" });
    const field = (name: string) => within(editor).getByLabelText(name);

    // Saving too early says what is missing, beside its field.
    fireEvent.click(button("Save", editor));
    expect(editor.textContent).toContain("Give it a name");
    expect(editor.textContent).toContain("Add at least one step");
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(field("Name"), { target: { value: "Read later" } });
    fireEvent.change(field("Starts"), { target: { value: "tag" } });
    fireEvent.change(field("The tag that starts it"), { target: { value: "#read-later" } });
    fireEvent.click(button("Add a step", editor));
    pickFromMenu("Add a journal line");
    fireEvent.change(field("The line"), { target: { value: "To read: {{link}}" } });
    fireEvent.click(button("Add a step", editor));
    pickFromMenu("Move the note");
    fireEvent.change(field("Where to"), { target: { value: "reading" } });
    fireEvent.click(button("Move step 2 up", editor));
    expect(editor.textContent).toContain("When a note gets #read-later: propose to move it to project Reading and add a line to the journal.");
    expect((field("The line") as HTMLInputElement).value).toBe("To read: {{link}}");

    fireEvent.click(button("Save", editor));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const [path, hash, draft] = save.mock.calls[0]! as [null, null, Draft];
    expect([path, hash]).toEqual([null, null]);
    expect(draft).toMatchObject({
      title: "Read later",
      when: { kind: "tag", tag: "read-later" },
      steps: [
        { kind: "move", project: "reading" },
        { kind: "journal", text: "To read: {{link}}" },
      ],
      withoutReview: false,
    });
    // It is off, and turning it on is the next thing asked.
    expect(await screen.findByRole("dialog", { name: "Turn on “Read later”" })).toBeTruthy();
    expect((await vault.automations()).find((a) => a.title === "Read later")!.on).toBe(false);
  });

  it("offers writing without a look only while no agent is asked, and tells which agent is ready", async () => {
    vi.spyOn(vault, "automations").mockResolvedValue([]);
    await show();
    fireEvent.click(await screen.findByRole("button", { name: /Your own/ }));
    const editor = await screen.findByRole("dialog", { name: "New automation" });
    fireEvent.click(within(editor).getByRole("checkbox", { name: /Write without asking me/ }));
    expect(editor.textContent).not.toContain("propose its changes");
    fireEvent.click(button("Add a step", editor));
    expect(screen.queryByRole("menuitem", { name: "Move the note" })).toBeNull();
    pickFromMenu("Ask an agent");
    expect(within(editor).queryByRole("checkbox", { name: /Write without asking me/ })).toBeNull();
    expect(editor.textContent).toContain("propose its changes");
    expect(await within(editor).findByText("Not ready")).toBeTruthy();
    fireEvent.click(within(editor).getByRole("radio", { name: /Codex/ }));
    expect(editor.textContent).toContain("Codex is not installed on this computer.");
  });

  it("lets the model be picked from those the agent takes, or named, and keeps it in the file", async () => {
    const [week] = (await vault.automations()).filter((a) => a.title === "Sort the inbox");
    const save = vi.spyOn(vault, "automationSave");
    await show(week!.path);
    // The page says who is asked, and leads straight to the choice.
    fireEvent.click(await screen.findByRole("button", { name: "Claude Code, your usual model" }));
    const editor = await screen.findByRole("dialog", { name: "Edit automation" });
    const list = within(editor).getByRole("listbox", { name: "Model" });
    await waitFor(() => expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["Your usual model", "HaikuFast, for simple tasks", "SonnetFor light, clear tasks", "OpusFor most work", "FableFor the hardest work"]));
    fireEvent.click(within(list).getByRole("option", { name: /^Opus/ }));
    expect(within(editor).queryByRole("listbox")).toBeNull();
    const model = () => within(editor).getByRole("button", { name: /^Model: / });
    expect(model().textContent).toBe("Opus");

    // Any other name can be typed, unless it could not be one.
    fireEvent.click(model());
    const find = within(editor).getByRole("textbox", { name: "Find in Model" });
    fireEvent.change(find, { target: { value: "two words" } });
    expect(within(within(editor).getByRole("listbox", { name: "Model" })).queryAllByRole("option")).toEqual([]);
    fireEvent.change(find, { target: { value: "claude-of-my-own" } });
    fireEvent.keyDown(find, { key: "Enter" });
    expect(model().textContent).toBe("claude-of-my-own");
    fireEvent.click(button("Save", editor));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![2].steps).toEqual([{ kind: "ask", engine: "claude-code", model: "claude-of-my-own" }]);
    // The question before it is turned on says it too.
    expect((await screen.findByRole("dialog", { name: "Turn on “Sort the inbox”" })).textContent).toContain("Claude Code, claude-of-my-own");
  });

  it("asks the chat's provider for its models once the choice is opened", async () => {
    const chat = scriptedChat([{ ...PREVIEW_PROVIDER, model: "model-large" }]);
    chat.models = ["model-large", "model-small"];
    resetChat(chat);
    vi.spyOn(vault, "automations").mockResolvedValue([]);
    await show();
    fireEvent.click(await screen.findByRole("button", { name: /Your own/ }));
    const editor = await screen.findByRole("dialog", { name: "New automation" });
    fireEvent.click(button("Add a step", editor));
    pickFromMenu("Ask an agent");
    fireEvent.click(await within(editor).findByRole("radio", { name: /Built-in chat/ }));
    expect(button("Provider: The one the chat uses", editor)).toBeTruthy();
    expect(chat.drafts).toEqual([]);
    fireEvent.click(button("Model: Your usual model", editor));
    expect((await within(editor).findByRole("option", { name: "model-small" })).textContent).toBe("model-small");
    expect(within(editor).getByRole("option", { name: "Your usual model model-large" })).toBeTruthy();
    expect(chat.drafts.map((d) => [d.provider.name, d.key])).toEqual([[PREVIEW_PROVIDER.name, null]]);
    fireEvent.click(within(editor).getByRole("option", { name: "model-small" }));
    // Another agent has other models.
    fireEvent.click(within(editor).getByRole("radio", { name: /Codex/ }));
    expect(button("Model: Your usual model", editor)).toBeTruthy();
  });

  it("does not lose what was typed when it is closed", async () => {
    vi.spyOn(vault, "automations").mockResolvedValue([]);
    await show();
    fireEvent.click(await screen.findByRole("button", { name: /Weekly review/ }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "My week" } });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    const [words, action] = toast.mock.calls.at(-1)! as [string, { run(): void }];
    expect(words).toBe("“My week” was not saved");
    act(() => action.run());
    expect(((await screen.findByLabelText("Name")) as HTMLInputElement).value).toBe("My week");
  });

  it("shows what it would do, and that nothing was changed", async () => {
    await show();
    fireEvent.click(button("More for Weekly review", await row("Weekly review")));
    pickFromMenu("Try it");
    const sheet = await screen.findByRole("dialog", { name: "What “Weekly review” would do" });
    expect(await within(sheet).findByText("Nothing was changed.")).toBeTruthy();
    expect(within(sheet).getByRole("article")).toBeTruthy();
    expect(within(sheet).getByRole("list", { name: "Its steps" }).textContent).toContain("weekly review");
  });
});

describe("turning on", () => {
  it("says what it does and uses first, and turns on exactly the file that was shown", async () => {
    const inbox = (await vault.automations()).find((a) => a.title === "Sort the inbox")!;
    await vault.automationSwitch(inbox.path, inbox.hash, false);
    const flip = vi.spyOn(vault, "automationSwitch");
    await show();
    fireEvent.click(within(await row("Sort the inbox")).getByRole("switch"));
    const dialog = await screen.findByRole("dialog", { name: "Turn on “Sort the inbox”" });
    expect(flip).not.toHaveBeenCalled();
    await waitFor(() => expect(dialog.textContent).toContain("About 20,000 tokens a run, an estimate."));
    expect(dialog.textContent).toContain("stopped at 200,000 tokens, 20 requests or 10 minutes, or at $0.50");
    expect(dialog.textContent).toContain("Never more than 10 a day.");
    expect(dialog.textContent).toContain("Uses your own sign-in and counts towards your plan.");
    expect(dialog.textContent).toContain("Only while this computer and KastenFlow are on.");
    expect(dialog.textContent).toContain("Nothing is in your notes until you apply them.");
    fireEvent.click(button("Turn on", dialog));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(flip).toHaveBeenCalledWith(inbox.path, inbox.hash, true);
  });

  it("stays, with the reason, when it is refused", async () => {
    vi.spyOn(vault, "automationSwitch").mockRejectedValue(new Error("It changed since you looked at it"));
    await show();
    fireEvent.click(within(await row("Reading list")).getByRole("switch"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("written at once, without your look");
    expect(dialog.textContent).toContain("it costs nothing");
    fireEvent.click(button("Turn on", dialog));
    expect((await within(dialog).findByRole("alert")).textContent).toContain("It changed since you looked at it");
  });
});

describe("a result", () => {
  const result = () => screen.findByRole("region", { name: /^Results of “Weekly review”/ });

  it("is applied as one change that Undo takes back", async () => {
    await show(WEEK);
    const box = await result();
    expect(await within(box).findByRole("article")).toBeTruthy();
    vi.spyOn(vault, "automationApply").mockResolvedValue({ status: "applied", commit: "abc", paths: ["library/week.md"] });
    fireEvent.click(button("Apply", box));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Applied 1 change from “Weekly review”", expect.objectContaining({ label: "Undo" })));
  });

  it("asks before it is discarded, and then waits no more", async () => {
    await show(WEEK);
    const box = await result();
    fireEvent.click(button("Discard", box));
    fireEvent.click(button("Discard", within(box).getByRole("alertdialog")));
    await waitFor(() => expect(screen.queryByRole("region", { name: /^Results of/ })).toBeNull());
    expect((await vault.automationRuns(WEEK, 9))[0]!.state).toBe("discarded");
  });

  it("is worked out again when the notes changed meanwhile, and says what is left in Review", async () => {
    const runs = await vault.automationRuns(WEEK, 9);
    vi.spyOn(vault, "automationRuns").mockResolvedValue(runs.map((run, i) => (i === 0 ? { ...run, proposals: ["p1"] } : run)));
    const fresh = await vault.automationChanges(runs[0]!.id);
    const read = vi.spyOn(vault, "automationChanges").mockResolvedValue({ ...fresh, files: fresh.files.map((f) => ({ ...f, stale: true })) });
    await show(WEEK);
    const box = await result();
    await within(box).findByText(/changed since the automation staged/);
    expect((button("Apply", box) as HTMLButtonElement).disabled).toBe(true);
    read.mockResolvedValue(fresh);
    fireEvent.click(button("Recalculate", box));
    await waitFor(() => expect((button("Apply", box) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button("Look at it in Review", box));
    expect(go).toHaveBeenLastCalledWith({ view: "review" });
  });

  it("keeps a history that says why one failed and what it used", async () => {
    await show("automations/sort-the-inbox.md");
    const list = await screen.findByRole("list", { name: "Runs, the newest first" });
    fireEvent.click(within(list).getAllByRole("button")[0]!);
    expect(list.textContent).toContain("It reached the limit of 20 requests");
    expect(list.textContent).toContain("20 requests, 61,000 tokens, about $0.21 (an estimate)");
    const run = vi.spyOn(vault, "automationRun");
    fireEvent.click(button("Run again", list));
    await waitFor(() => expect(run).toHaveBeenCalledWith("automations/sort-the-inbox.md"));
  });

  it("takes back from the history what a run wrote", async () => {
    const path = "automations/sort-the-inbox.md";
    const runs = await vault.automationRuns(path, 9);
    const written = { ...runs[0]!, state: "applied" as const, wrote: ["library/week.md"], after: "abc" };
    vi.spyOn(vault, "automationRuns").mockResolvedValue([written, { ...written, id: "older", after: null }]);
    const undo = vi.spyOn(vault, "undoCommit").mockRejectedValue(new Error("A file changed since"));
    await show(path);
    const list = await screen.findByRole("list", { name: "Runs, the newest first" });
    for (const row of within(list).getAllByRole("button")) fireEvent.click(row);
    fireEvent.click(button("Undo", list));
    await waitFor(() => expect(undo).toHaveBeenCalledWith("abc"));
  });

  it("is named in one quiet line elsewhere, which opens it", async () => {
    useWorkspace.setState({ client: vault, go });
    const view = render(<Waiting />);
    expect(await screen.findByText("Results waiting from Weekly review")).toBeTruthy();
    fireEvent.click(button("Look"));
    expect(go).toHaveBeenLastCalledWith({ view: "automations", path: WEEK });
    const waiting = (await vault.automationRuns(WEEK, 9)).find((r) => r.state === "waiting")!;
    await act(() => vault.automationDiscard(waiting.id));
    await waitFor(() => expect(view.container.textContent).toBe(""));
  });
});
