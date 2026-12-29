// The Inbox from the keyboard, against the preview vault: each key finishes the
// item on show and has the next one there at once, never touches an item
// twice, and is taken back by U.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import { useShell } from "../../lib/store";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { Inbox } from "./Inbox";

const CAPTURE_TAG =
  "name: capture\ncolor: blue\nproperties:\n  - {key: url, type: url}\n  - {key: site, type: text}\n  - {key: captured, type: date}\n  - {key: status, type: select, options: [New, Read, Filed]}\n  - {key: reading, type: select, options: [Unread, Reading, Finished]}\n";
const TASK_TAG = "name: task\ncolor: green\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\n";

const iso = (daysAgo: number) => `${dayFrom(-daysAgo)}T09:00:00`;
function clip(title: string, url: string, daysAgo: number, extra = "") {
  return `---\nid: ${title.toLowerCase().replace(/\W/g, "-")}\ntitle: ${title}\ntype: card\ncreated: ${iso(daysAgo)}\ntags: [capture]\nprops:\n  url: ${url}\n  site: example.com\n  captured: ${dayFrom(-daysAgo)}\n  status: New\n${extra}---\nWhat ${title} says.\n`;
}

const SEED: Record<string, string> = {
  "tags/capture.yaml": CAPTURE_TAG,
  "tags/task.yaml": TASK_TAG,
  "projects/pottery/_project.md": "---\nid: pottery\ntitle: Pottery\ntype: project\n---\nThe studio.\n",
  "projects/pottery/pages/firing.md": "---\nid: firing\ntitle: Firing log\ntype: page\n---\nCone six.\n",
  "inbox/kiln.md": clip("Kiln guide", "https://example.com/kiln", 1),
  "inbox/plain.md": `---\nid: plain\ntitle: Plain thought\ntype: card\ncreated: ${iso(2)}\n---\nFor the **pottery** studio.\n`,
  "library/old.md": clip("Old article", "https://example.com/old", 40),
};

let vault: MemoryVault;
const real = { trash: useWorkspace.getState().trash };

async function start(seed: Record<string, string> = SEED, triage = true) {
  vault = new MemoryVault(seed);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  const view = render(<Inbox triage={triage} />);
  await act(async () => {});
  return view;
}

const press = (key: string, more: KeyboardEventInit = {}) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more }));
const lift = (key: string) => act(async () => void fireEvent.keyUp(document.activeElement ?? document.body, { key }));
const hit = async (key: string) => {
  await press(key);
  await lift(key);
};
const heading = () => screen.queryByRole("heading", { level: 2 })?.textContent;
const titles = () => screen.getAllByRole("row").map((row) => row.querySelector(".ui-row-title")?.textContent).filter(Boolean);
const notices = () => useWorkspace.getState().toasts.map((t) => t.text);
const pathOf = async (title: string) => (await vault.list()).find((n) => n.title === title)?.path;
const props = async (path: string) => (await vault.read(path)).meta.props;
const eventually = (check: () => Promise<void> | void) => waitFor(check);

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  useWorkspace.setState(real);
  useShell.getState().setMoving(null);
  usePrefs.setState({ singleKeys: true });
});

describe("the list and the item", () => {
  it("has the Inbox and the unfiled captures, newest first, with the first one shown", async () => {
    await start();
    expect(titles()).toEqual(["Kiln guide", "Plain thought", "Old article"]);
    expect(screen.getByText("3 to sort")).toBeTruthy();
    expect(heading()).toBe("Kiln guide");
    await hit("j");
    expect(heading()).toBe("Plain thought");
    await hit("ArrowDown");
    expect(heading()).toBe("Old article");
    await hit("k");
    expect(heading()).toBe("Plain thought");
  });

  it("opens with the keys on the list, not in the capture field; C goes to it and Esc comes back", async () => {
    await start();
    expect(document.activeElement).toBe(screen.getByRole("grid", { name: "Inbox" }));
    await hit("c");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Quick note" }));
    await hit("Escape");
    expect(document.activeElement).toBe(screen.getByRole("grid", { name: "Inbox" }));
  });

  it("a click shows an item, Enter opens its page, and Enter on a button is the button's", async () => {
    await start();
    fireEvent.click(screen.getByText("Old article"));
    expect(heading()).toBe("Old article");
    const button = screen.getByRole("button", { name: "Task" });
    fireEvent.keyDown(button, { key: "Enter" });
    expect(useWorkspace.getState().place.view).not.toBe("page");
    act(() => screen.getByRole("grid", { name: "Inbox" }).focus());
    await hit("Enter");
    expect(useWorkspace.getState().place).toMatchObject({ view: "page", path: "library/old.md" });
  });

  it("shows the whole text, not only how it starts", async () => {
    const long = Array.from({ length: 80 }, (_, i) => `Line ${i + 1} of a long thought.`).join("\n\n");
    await start({ "inbox/long.md": `---\ntitle: A long thought\ntype: card\n---\n${long}\n` });
    await eventually(() => expect(screen.getByRole("region", { name: "The whole text" }).textContent).toContain("Line 80 of a long thought."));
  });

  it("stays as it was when its tab is hidden and shown again", async () => {
    vault = new MemoryVault(SEED);
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), toasts: [] });
    const tab = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Inbox triage />
      </Activity>
    );
    const view = render(tab("visible"));
    await hit("j");
    const drawn = await screen.findByText("pottery", { selector: "strong" });
    view.rerender(tab("hidden"));
    view.rerender(tab("visible"));
    await act(async () => {});
    expect(screen.getByText("pottery", { selector: "strong" })).toBe(drawn);
  });

  it("chooses the first item when it is asked for by name while it is open", async () => {
    const view = await start(SEED, false);
    await hit("j");
    view.rerender(<Inbox triage />);
    await eventually(() => expect(heading()).toBe("Kiln guide"));
    expect(document.activeElement).toBe(screen.getByRole("grid", { name: "Inbox" }));
  });

  it("has one calm line and the field when nothing waits, and takes up what is caught then", async () => {
    await start({ "library/a.md": "---\ntitle: A\n---\n" });
    expect(screen.getByText("Nothing to sort")).toBeTruthy();
    const field = screen.getByRole("textbox", { name: "Quick note" });
    fireEvent.change(field, { target: { value: "Fresh thought" } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    await eventually(() => expect(heading()).toBe("Fresh thought"));
  });
});

describe("a place for it", () => {
  it("1 files the item where it probably belongs, the next is there, and U has it back", async () => {
    await start();
    await hit("j");
    const home = await screen.findByRole("region", { name: "Suggested home" });
    expect(within(home).getAllByRole("button")[0]!.textContent).toContain("Pottery");
    await hit("1");
    expect(heading()).toBe("Old article");
    await eventually(async () => expect(await pathOf("Plain thought")).toBe("projects/pottery/cards/plain.md"));
    expect(notices().at(-1)).toBe("Moved “Plain thought” to Pottery");
    await hit("u");
    await eventually(async () => expect(await pathOf("Plain thought")).toBe("inbox/plain.md"));
    await eventually(() => expect(heading()).toBe("Plain thought"));
  });

  it("M opens the window's list of places, and files what is chosen there; a capture in Pages does not come back", async () => {
    await start();
    await hit("m");
    expect(useShell.getState().moving).toBe("inbox/kiln.md");
    const { movingBy, setMoving } = useShell.getState();
    await act(async () => {
      setMoving(null);
      movingBy!({ kind: "move", project: null });
    });
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("library/kiln.md"));
    expect(await props("library/kiln.md")).toMatchObject({ status: "Filed", url: "https://example.com/kiln" });
    expect(titles()).toEqual(["Plain thought", "Old article"]);
    await hit("u");
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("inbox/kiln.md"));
    expect((await props("inbox/kiln.md")).status).toBe("New");
  });

  it("B puts it on a whiteboard and out of the Inbox; U takes the card off, not the note", async () => {
    await start();
    const board = await vault.createBoard("Studio", null);
    await hit("b");
    await act(async () => void fireEvent.click(await screen.findByRole("option", { name: /Studio/ })));
    await eventually(async () => expect((await vault.board(board)).nodes.length).toBe(1));
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("library/kiln.md"));
    await hit("u");
    await eventually(async () => expect((await vault.board(board)).nodes.length).toBe(0));
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("inbox/kiln.md"));
  });
});

describe("what else it can become", () => {
  it("A makes it a task with its text, and U has the capture back as it was", async () => {
    await start();
    const before = (await vault.read("inbox/kiln.md")).meta;
    await hit("a");
    expect(heading()).toBe("Plain thought");
    await eventually(() => expect(notices()).toContain("Made “Kiln guide” a task"));
    const task = await vault.read((await pathOf("Kiln guide"))!);
    expect(task.meta).toMatchObject({ kind: "page", path: "library/kiln.md", tags: ["task"], props: { status: "Todo", url: "https://example.com/kiln" } });
    expect(task.text).toContain("What Kiln guide says.");
    await hit("u");
    await eventually(async () => expect((await vault.read("inbox/kiln.md")).meta).toMatchObject({ kind: before.kind, tags: before.tags, props: before.props }));
  });

  it("P keeps it as a page", async () => {
    await start();
    await hit("p");
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("library/kiln.md"));
    expect((await vault.read("library/kiln.md")).meta.kind).toBe("page");
    expect(heading()).toBe("Plain thought");
  });

  it("Y writes it into the journal", async () => {
    await start();
    await hit("y");
    await eventually(async () => expect(await pathOf("Kiln guide")).toBeUndefined());
    const today = dayFrom(0);
    expect((await vault.read(`journal/${today.slice(0, 4)}/${today}.md`)).text).toContain("What Kiln guide says.");
  });

  it("T tags it and it stays", async () => {
    await start();
    await hit("t");
    const field = await screen.findByRole("textbox", { name: "Add tag" });
    fireEvent.change(field, { target: { value: "someday" } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    await eventually(async () => expect((await vault.read("inbox/kiln.md")).meta.tags).toEqual(["capture", "someday"]));
    expect(heading()).toBe("Kiln guide");
  });

  it("D has it come back on a day typed in, and leaves everything else in it alone", async () => {
    await start();
    await hit("d");
    const picker = await screen.findByRole("dialog", { name: "Put off until" });
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("Tomorrow"), expect.stringContaining("In a week"), expect.stringContaining("In a month")]);
    const field = within(picker).getByRole("textbox");
    fireEvent.change(field, { target: { value: dayFrom(10) } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    await eventually(async () => expect((await props("inbox/kiln.md")).review_after).toBe(dayFrom(10)));
    expect(await props("inbox/kiln.md")).toMatchObject({ url: "https://example.com/kiln", captured: dayFrom(-1) });
    expect(heading()).toBe("Plain thought");
    // It waits at the end of the list.
    fireEvent.click(await screen.findByRole("button", { name: "1 comes back later" }));
    expect(titles()).toEqual(["Plain thought", "Old article", "Kiln guide"]);
    await hit("u");
    await eventually(async () => expect((await props("inbox/kiln.md")).review_after).toBeUndefined());
    await eventually(() => expect(heading()).toBe("Kiln guide"));
  });

  it("reads the name of today's weekday as the next one", async () => {
    await start();
    await hit("d");
    const field = within(await screen.findByRole("dialog", { name: "Put off until" })).getByRole("textbox");
    fireEvent.change(field, { target: { value: new Date().toLocaleDateString("en-GB", { weekday: "long" }) } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    await eventually(async () => expect((await props("inbox/kiln.md")).review_after).toBe(dayFrom(7)));
  });

  it("has an item back whose day has come", async () => {
    await start({ ...SEED, "inbox/kiln.md": clip("Kiln guide", "https://example.com/kiln", 1, `  review_after: ${dayFrom(-1)}\n`), "inbox/plain.md": clip("Plain thought", "https://example.com/p", 2, `  review_after: ${dayFrom(3)}\n`) });
    expect(titles()).toEqual(["Kiln guide", "Old article"]);
  });

  it("keeps it as a note from the more menu, marked Filed where it lies", async () => {
    await start();
    await hit("j");
    await hit("j");
    fireEvent.click(within(screen.getByRole("toolbar", { name: "What to do with it" })).getByRole("button", { name: "More" }));
    await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: /Keep as a note/ })));
    await eventually(async () => expect((await props("library/old.md")).status).toBe("Filed"));
    expect(titles()).toEqual(["Kiln guide", "Plain thought"]);
  });

  it("marks a reading state from the more menu, and nothing else changes", async () => {
    await start();
    const choose = async (name: string) => {
      fireEvent.click(within(screen.getByRole("toolbar", { name: "What to do with it" })).getByRole("button", { name: "More" }));
      await act(async () => void fireEvent.click(await screen.findByRole("menuitemcheckbox", { name })));
    };
    await choose("Reading");
    await eventually(async () => expect((await props("inbox/kiln.md")).reading).toBe("Reading"));
    expect(await props("inbox/kiln.md")).toMatchObject({ status: "New", captured: dayFrom(-1) });
    await choose("Reading");
    await eventually(async () => expect((await props("inbox/kiln.md")).reading).toBeUndefined());
  });

  it("joins a collection that is made of tags, and says why it cannot join another", async () => {
    await start();
    await vault.createCollection("Reading list", { query: "#reading #papers" });
    await vault.createCollection("Hot topics", { query: "kiln glaze" });
    fireEvent.click(within(screen.getByRole("toolbar", { name: "What to do with it" })).getByRole("button", { name: "More" }));
    await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: /Add to a collection/ })));
    const picker = await screen.findByRole("dialog", { name: "Add to collection" });
    const other = await within(picker).findByRole("option", { name: /Hot topics/ });
    expect(other.getAttribute("aria-disabled")).toBe("true");
    expect(other.textContent).toContain("A search: notes match it");
    await act(async () => void fireEvent.click(within(picker).getByRole("option", { name: /Reading list/ })));
    await eventually(async () => expect((await vault.read("inbox/kiln.md")).meta.tags).toEqual(["capture", "reading", "papers"]));
    await hit("u");
    await eventually(async () => expect((await vault.read("inbox/kiln.md")).meta.tags).toEqual(["capture"]));
  });
});

describe("keys that must not do too much", () => {
  it("a held Del trashes one item", async () => {
    await start();
    const trash = vi.fn(() => Promise.resolve<string | null>(null));
    useWorkspace.setState({ trash });
    await press("Delete");
    for (let i = 0; i < 3; i++) await press("Delete", { repeat: true });
    expect(trash).toHaveBeenCalledTimes(1);
  });

  it("a key pressed while the last change is still being saved is for the item on show now, and the saves come one by one", async () => {
    await start();
    const done: ((to: string | null) => void)[] = [];
    const trash = vi.fn((_path: string) => new Promise<string | null>((next) => done.push(next)));
    useWorkspace.setState({ trash });
    await hit("Delete");
    expect(heading()).toBe("Plain thought");
    await hit("Delete");
    expect(heading()).toBe("Old article");
    expect(trash.mock.calls.map(([path]) => path)).toEqual(["inbox/kiln.md"]);
    // The first one could not go: it is in the list again, and the second is tried.
    await act(async () => done[0]!(null));
    expect(trash.mock.calls.map(([path]) => path)).toEqual(["inbox/kiln.md", "inbox/plain.md"]);
    expect(titles()).toEqual(["Kiln guide", "Old article"]);
    expect(heading()).toBe("Old article");
    await act(async () => done[1]!(null));
  });

  it("U right after a key waits for that key's change", async () => {
    await start();
    await act(async () => {
      fireEvent.keyDown(document.activeElement!, { key: "Delete" });
      fireEvent.keyUp(document.activeElement!, { key: "Delete" });
      fireEvent.keyDown(document.activeElement!, { key: "u" });
    });
    await eventually(() => expect(notices().at(-1)).toMatch(/^Restored/));
    expect(await pathOf("Kiln guide")).toBe("inbox/kiln.md");
    await eventually(() => expect(heading()).toBe("Kiln guide"));
  });

  it("does nothing while a dialog is open, in a field, or once something else took the key", async () => {
    await start();
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    await hit("Delete");
    expect(titles()).toHaveLength(3);
    dialog.remove();
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await hit("p");
    expect(titles()).toHaveLength(3);
    field.remove();
    const take = (event: Event) => event.preventDefault();
    document.addEventListener("keydown", take, true);
    await hit("p");
    document.removeEventListener("keydown", take, true);
    expect(titles()).toEqual(["Kiln guide", "Plain thought", "Old article"]);
  });

  it("leaves keys for another pane", async () => {
    const view = await start();
    const panes = document.createElement("div");
    panes.innerHTML = '<div class="kasten-pane"></div><div class="kasten-pane is-focused"></div>';
    document.body.append(panes);
    panes.firstElementChild!.append(view.container);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    await hit("p");
    expect(titles()).toHaveLength(3);
    panes.firstElementChild!.classList.add("is-focused");
    panes.lastElementChild!.classList.remove("is-focused");
    await hit("p");
    expect(titles()).toHaveLength(2);
    panes.remove();
  });

  it("has no single letters when they are turned off, and its buttons still work", async () => {
    usePrefs.setState({ singleKeys: false });
    await start();
    await hit("a");
    await hit("1");
    expect(titles()).toHaveLength(3);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Page" })));
    await eventually(async () => expect(await pathOf("Kiln guide")).toBe("library/kiln.md"));
  });
});

describe("several at once", () => {
  it("moves every picked item, with one Undo", async () => {
    await start();
    await hit("x");
    await press("ArrowDown", { shiftKey: true });
    const bar = screen.getByRole("toolbar", { name: "Picked items" });
    expect(bar.textContent).toContain("2 picked");
    await hit("m");
    await act(async () => void fireEvent.click(await within(bar).findByRole("option", { name: /Pottery/ })));
    await eventually(async () => expect((await vault.list()).filter((n) => n.project === "pottery" && n.kind === "card").map((n) => n.title).sort()).toEqual(["Kiln guide", "Plain thought"]));
    expect(screen.queryByRole("toolbar", { name: "Picked items" })).toBeNull();
    expect(notices().at(-1)).toBe("Moved 2 items to Pottery");
    await hit("u");
    await eventually(() => expect(titles()).toEqual(["Kiln guide", "Plain thought", "Old article"]));
  });

  it("Esc lets go of what is picked, then of the item", async () => {
    await start();
    await hit("x");
    await hit("Escape");
    expect(screen.queryByRole("toolbar", { name: "Picked items" })).toBeNull();
    expect(heading()).toBe("Kiln guide");
    await hit("Escape");
    expect(heading()).toBeUndefined();
  });

  it("shows only this week from the more menu", async () => {
    await start();
    fireEvent.click(screen.getAllByRole("button", { name: "More" })[0]!);
    await act(async () => void fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Only this week" })));
    expect(titles()).toEqual(["Kiln guide", "Plain thought"]);
    fireEvent.click(screen.getByRole("button", { name: "Only this week" }));
    expect(titles()).toHaveLength(3);
  });
});

describe("where it came from", () => {
  it("names the site and links to it, and links only a web address", async () => {
    await start({ ...SEED, "inbox/kiln.md": clip("Kiln guide", "javascript:alert(1)", 1) });
    expect(screen.getByText(/^Saved from example\.com, yesterday/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Open the page/ })).toBeNull();
    await hit("j");
    await hit("j");
    expect(screen.getByRole("button", { name: "Open the page at example.com" }).getAttribute("title")).toBe("https://example.com/old");
  });

  it("says that a page was saved before, only where it was", async () => {
    await start({ ...SEED, "library/before.md": clip("Kiln guide, an earlier copy", "https://www.example.com/kiln?utm_source=feed", 30) });
    const notice = await screen.findByRole("note", { name: "Already saved" });
    expect(notice.textContent).toContain(`Already saved on ${dayFrom(-30)}`);
    // Snapshots need the desktop app: the preview offers none.
    expect(within(notice).queryByRole("button", { name: "Save another snapshot" })).toBeNull();
    fireEvent.click(within(notice).getByRole("button", { name: /^Open/ }));
    expect(useWorkspace.getState().place).toMatchObject({ view: "page", path: "library/before.md" });
    await hit("j");
    expect(screen.queryByRole("note", { name: "Already saved" })).toBeNull();
  });
});
