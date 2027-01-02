import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { fetchPutOff } from "../../lib/later";
import { useShell } from "../../lib/store";
import { AppShell } from "../../shell/AppShell";
import { usePeek } from "../peek/store";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { loadPagesBar } from "../pick/PagesBar";
import { LibraryView } from "./LibraryView";

// As once the window has rested a moment.
beforeAll(fetchPutOff);

const SEED = {
  "library/welcome.md": "---\nid: W1\ntitle: Welcome\nicon: 👋\ntags: [guide]\n---\nHello [[Roadmap]].\n",
  "projects/demo/_project.md": "---\ntitle: Demo project\ntype: project\n---\nThe project.\n",
  "projects/demo/pages/roadmap.md": "---\ntitle: Roadmap\ntags: [plan]\n---\nFirst steps.\n\n## Later\n\n" + "Filler text. ".repeat(40) + "Build the thumbnail cache.\n",
  "projects/demo/cards/metric.md": "---\ntitle: Diff metric\ntype: card\n---\nA hash-matched diff.\n",
  "inbox/idea.md": "---\ntitle: An idea\n---\nThink about it.\n",
  "templates/paper.md": '---\ntitle: "{{title}}"\n---\n## Abstract\n',
};

let vault: MemoryVault;

// The "Move to" picker loads when it is opened; its load time is not what these tests are about.
beforeAll(async () => {
  await import("../workspace/overlays/MovePicker");
  await loadPagesBar();
}, 60_000);

/** An action of the bar that has no button of its own. */
const fromAll = (name: string) => {
  fireEvent.click(within(screen.getByRole("toolbar", { name: "Picked cards" })).getByRole("button", { name: /^All/ }));
  fireEvent.click(screen.getByRole("option", { name }));
};

/** Opens the app on `seed` and goes to All notes from the sidebar. */
async function openLibrary(seed: Record<string, string> = SEED, prepare?: (vault: MemoryVault) => void) {
  vault = new MemoryVault(seed);
  prepare?.(vault);
  // The sidebar pins a few views; this one is pinned so its button is there to click.
  usePrefs.setState({ navPinned: ["library"] });
  render(<AppShell connect={async () => ({ client: vault })} />);
  const sidebar = await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => fireEvent.click(within(sidebar).getByRole("button", { name: "All notes" })));
  return screen.getByRole("searchbox", { name: "Find a note" });
}

const grid = () => screen.getByRole("grid", { name: "Cards" });
const card = (title: string) => within(grid()).getByRole("row", { name: title });
// Plain DOM queries: role queries get slow on hundreds of cards in jsdom.
const titles = () => [...grid().querySelectorAll("[data-row]")].map((row) => row.getAttribute("aria-label"));

beforeEach(() => {
  localStorage.clear();
  // Fresh tabs too: a tab that still shows the Library keeps what an earlier test typed in it.
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, shortcutsOpen: false, panels: [], sourceOpen: false });
});
afterEach(cleanup);

/** Shows one type only, through the filter button. */
const onlyType = (type: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  fireEvent.click(screen.getByRole("menuitem", { name: /^Type/ }));
  fireEvent.click(screen.getByRole("option", { name: type }));
};

/** How many the Library holds, after its name. */
const total = () => document.querySelector(".ui-panebar-count")?.textContent;

describe("All notes", () => {
  it("shows every note as a card with the total count, search box focused", async () => {
    const search = await openLibrary();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("All notes");
    expect(total()).toBe("5");
    expect(titles().sort()).toEqual(["An idea", "Demo project", "Diff metric", "Roadmap", "Welcome"]);
    expect(document.activeElement).toBe(search);
    // Each card says where it lives; counts load from the index.
    expect(card("Diff metric").textContent).toContain("Demo project");
    expect(card("An idea").textContent).toContain("Inbox");
    expect(await within(card("Roadmap")).findByLabelText("1 backlink")).toBeTruthy();
    // Each kind of note has its colour: a card's icon sits on a tile of it.
    const tile = (title: string) => card(title).querySelector("[data-kind-color]")!.getAttribute("data-kind-color");
    expect([tile("An idea"), tile("Welcome"), tile("Demo project")]).toEqual(["yellow", "blue", "purple"]);
  });

  it("finds cards as you type, and by their full text after a pause", async () => {
    const search = await openLibrary();
    fireEvent.change(search, { target: { value: "diff" } });
    expect(await within(grid()).findByRole("row", { name: "Diff metric" })).toBeTruthy();
    expect(within(grid()).queryByRole("row", { name: "Welcome" })).toBeNull();
    // Only the body of Roadmap says this, beyond its excerpt.
    fireEvent.change(search, { target: { value: "thumbnail" } });
    expect(await screen.findByText("Searching the full text…")).toBeTruthy();
    const found = await screen.findByRole("row", { name: "Roadmap" });
    expect(found.textContent).toContain("thumbnail cache");
    expect(titles()).toEqual(["Roadmap"]);
    // Ctrl+F comes back to the box; Esc empties it.
    act(() => grid().focus());
    fireEvent.keyDown(window, { key: "f", ctrlKey: true });
    expect(document.activeElement).toBe(search);
    fireEvent.keyDown(search, { key: "Escape" });
    expect((search as HTMLInputElement).value).toBe("");
  });

  it("switches to the table, sorts by a header and remembers it", async () => {
    await openLibrary();
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    const table = grid();
    const header = within(table).getByRole("columnheader", { name: "Title" });
    fireEvent.click(within(header).getByRole("button"));
    expect(header.getAttribute("aria-sort")).toBe("ascending");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("gridcell")[1]!.textContent)).toEqual(["An idea", "Demo project", "Diff metric", "Roadmap", "👋Welcome"]);
    // Notes without an icon of their own show a line icon for their kind.
    expect(rows[0]!.querySelector("svg.kasten-glyph-line")).toBeTruthy();
    expect(rows[0]!.querySelector("[data-kind-color]")!.getAttribute("data-kind-color")).toBe("yellow");
    expect(JSON.parse(localStorage.getItem("kasten.library")!)).toMatchObject({ mode: "table", sort: { key: "title", dir: "asc" } });
  });

  it("has no cell in the table over more columns than there are: it would take the room of the titles", async () => {
    await openLibrary();
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    const columns = within(grid()).getAllByRole("columnheader").length;
    const rows = [...grid().querySelectorAll("tr")];
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows) expect([...row.cells].reduce((sum, cell) => sum + cell.colSpan, 0)).toBe(columns);
  });

  it("picks a card with X, as every list does", async () => {
    await openLibrary();
    fireEvent.keyDown(grid(), { key: "Home" });
    fireEvent.keyDown(grid(), { key: "x" });
    expect(document.querySelector(".kasten-library-grid [data-row]")!.getAttribute("aria-selected")).toBe("true");
  });

  it("selects two cards and tags them through the bulk bar", async () => {
    await openLibrary();
    fireEvent.click(card("Welcome"), { ctrlKey: true });
    fireEvent.click(card("An idea").querySelector("[data-pick]")!);
    expect(card("Welcome").getAttribute("aria-selected")).toBe("true");
    const bar = screen.getByRole("toolbar", { name: "Picked cards" });
    expect(bar.textContent).toContain("2 picked");
    fireEvent.click(within(bar).getByRole("button", { name: /^Tag/ }));
    const input = within(screen.getByRole("dialog", { name: "Tag" })).getByRole("textbox");
    fireEvent.change(input, { target: { value: "#urgent" } });
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(await screen.findByText("Tagged 2 cards #urgent")).toBeTruthy();
    expect((await vault.read("library/welcome.md")).meta.tags).toEqual(["guide", "urgent"]);
    expect((await vault.read("inbox/idea.md")).meta.tags).toEqual(["urgent"]);
    expect((await vault.read("projects/demo/pages/roadmap.md")).meta.tags).toEqual(["plan"]);
    // They stay picked for the next thing, as in every view, and show their new tag.
    expect(screen.getByRole("toolbar", { name: "Picked cards" }).textContent).toContain("2 picked");
    expect(card("An idea").textContent).toContain("urgent");
  });

  it("moves selected cards to a project", async () => {
    await openLibrary();
    fireEvent.click(card("Welcome"), { ctrlKey: true });
    fireEvent.click(card("An idea"), { metaKey: true });
    fireEvent.click(screen.getByRole("button", { name: /^Move(?! to)/ }));
    const input = within(await screen.findByRole("dialog", { name: "Move to" })).getByRole("textbox");
    fireEvent.change(input, { target: { value: "demo" } });
    await act(async () => fireEvent.keyDown(input, { key: "Enter" }));
    expect(await screen.findByText("Moved 2 cards to Demo project")).toBeTruthy();
    expect((await vault.list()).map((n) => n.path)).toEqual(expect.arrayContaining(["projects/demo/pages/welcome.md", "projects/demo/cards/idea.md"]));
  });

  it("adds selected cards to a new board", async () => {
    await openLibrary();
    fireEvent.click(card("Diff metric"), { ctrlKey: true });
    fireEvent.click(card("Roadmap"), { ctrlKey: true });
    fromAll("Add to a whiteboard");
    const picker = screen.getByRole("dialog", { name: "Add to whiteboard" });
    expect(await within(picker).findByText("No whiteboards yet")).toBeTruthy();
    fireEvent.change(within(picker).getByRole("textbox"), { target: { value: "Ideas" } });
    await act(async () => fireEvent.keyDown(within(picker).getByRole("textbox"), { key: "Enter" }));
    expect(await screen.findByText("Added 2 cards to “Ideas”")).toBeTruthy();
    const [board] = await vault.boards();
    // Both notes share the demo project, so the board goes there.
    expect(board).toMatchObject({ path: "projects/demo/boards/ideas.canvas", nodes: 2 });
    expect(await within(card("Roadmap")).findByLabelText("On 1 board")).toBeTruthy();
  });

  it("opens the selected cards side by side in the side stack, first on top", async () => {
    await openLibrary();
    useWorkspace.getState().clearStack();
    fireEvent.click(card("Roadmap"), { ctrlKey: true });
    fireEvent.click(card("An idea"), { ctrlKey: true });
    fromAll("Open side by side");
    const { stack, stackOpen } = useWorkspace.getState();
    expect(stackOpen).toBe(true);
    expect(stack).toHaveLength(2);
    expect(new Set(stack)).toEqual(new Set(["projects/demo/pages/roadmap.md", "inbox/idea.md"]));
    expect(await screen.findByText("Opened 2 in the side stack")).toBeTruthy();
  });

  it("moves across the grid by keys; Space opens beside, X picks, Esc lets go", async () => {
    const search = await openLibrary();
    /** The card the keys are on. */
    const at = () => document.getElementById(grid().getAttribute("aria-activedescendant") ?? "")?.getAttribute("aria-label");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(document.activeElement).toBe(grid());
    const [first, second, third] = titles();
    expect(at()).toBe(first);
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    expect(at()).toBe(second);
    // Beside the list, as in every list; the page follows the arrows.
    fireEvent.keyDown(grid(), { key: " " });
    expect(usePeek.getState().peek).toMatchObject({ path: card(second!).dataset.row, mode: "side" });
    expect(card(second!).getAttribute("aria-selected")).toBe("false");
    fireEvent.keyUp(grid(), { key: " " });
    fireEvent.keyDown(grid(), { key: "ArrowRight" });
    await expect.poll(() => usePeek.getState().peek?.path).toBe(card(third!).dataset.row);
    fireEvent.keyDown(grid(), { key: " " });
    expect(usePeek.getState().peek).toBeNull();
    fireEvent.keyDown(grid(), { key: "x" });
    expect(card(third!).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(grid(), { key: "ArrowLeft", shiftKey: true });
    expect(card(second!).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(grid(), { key: "a", ctrlKey: true });
    expect(screen.getByRole("toolbar", { name: "Picked cards" }).textContent).toContain("5 picked");
    fireEvent.keyDown(grid(), { key: "Escape" });
    expect(screen.queryByRole("toolbar", { name: "Picked cards" })).toBeNull();
  });

  it("takes the bar's letters while cards are picked: T tags, Ctrl+K lists everything", async () => {
    await openLibrary();
    fireEvent.click(card("Welcome"), { ctrlKey: true });
    fireEvent.keyDown(card("Welcome"), { key: "t" });
    const input = within(screen.getByRole("dialog", { name: "Tag" })).getByRole("textbox");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.keyDown(card("Welcome"), { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Everything for these" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: /palette/i })).toBeNull();
  });

  it("closes a menu with Esc, keeping the selection and the focus", async () => {
    await openLibrary();
    fireEvent.click(card("Welcome"), { ctrlKey: true });
    const bar = screen.getByRole("toolbar", { name: "Picked cards" });
    const button = within(bar).getByRole("button", { name: /^Move(?! to)/ });
    act(() => button.focus());
    fireEvent.click(button);
    const input = within(await screen.findByRole("dialog", { name: "Move to" })).getByRole("textbox");
    expect(document.activeElement).toBe(input);
    await act(async () => fireEvent.keyDown(input, { key: "Escape" }));
    expect(screen.queryByRole("dialog", { name: "Move to" })).toBeNull();
    expect(bar.textContent).toContain("1 picked");
    expect(document.activeElement).toBe(button);
  });

  it("asks before trashing more than five, and trashes through the store", async () => {
    const seed: Record<string, string> = { ...SEED };
    for (let i = 1; i <= 3; i++) seed[`inbox/extra-${i}.md`] = `---\ntitle: Extra ${i}\n---\nMore.\n`;
    await openLibrary(seed);
    fireEvent.click(card("Extra 1"), { ctrlKey: true });
    fireEvent.keyDown(card("Extra 1"), { key: "a", ctrlKey: true });
    const bar = () => screen.getByRole("toolbar", { name: "Picked cards" });
    fireEvent.click(within(bar()).getByRole("button", { name: "Move to Trash (Del)" }));
    const ask = screen.getByRole("alertdialog", { name: "Move 1 project and 7 cards to the trash?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(await vault.listTrash()).toEqual([]);
    expect(bar().textContent).toContain("8 picked");

    fireEvent.click(within(bar()).getByRole("button", { name: "Move to Trash (Del)" }));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Move to Trash" })));
    // The project goes whole: the two cards picked inside it went with it, not apart from it.
    expect(await screen.findByText("Moved 1 project and 5 cards, with everything in the project, to the trash")).toBeTruthy();
    const gone = await vault.listTrash();
    expect(gone).toHaveLength(6);
    expect(gone.find((t) => t.original === "projects/demo/_project.md")?.project?.pages).toBe(2);
    // One notice for all of them, whose one Undo brings them all back.
    const undo = screen.getAllByRole("button", { name: "Undo" });
    expect(undo).toHaveLength(1);
    await act(async () => fireEvent.click(undo[0]!));
    await expect.poll(async () => (await vault.listTrash()).length).toBe(0);
    expect((await vault.list()).filter((n) => n.path.startsWith("projects/demo/"))).toHaveLength(3);
  });

  it("filters by type, and clears filters when nothing matches", async () => {
    const search = await openLibrary();
    onlyType("Cards");
    expect(titles().sort()).toEqual(["An idea", "Diff metric"]);
    expect(JSON.parse(localStorage.getItem("kasten.library")!).filters.kind).toBe("card");
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(await screen.findByText("No card matches “nothing like this” and the filter that is on")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    await expect.poll(total).toBe("5");
    expect(titles()).toHaveLength(5);
    expect((search as HTMLInputElement).value).toBe("");
  });

  it("keeps a search as a collection, with its filters, and says what it could not keep", async () => {
    const search = await openLibrary();
    // Nothing to keep until the Library is searched or filtered.
    expect(screen.queryByRole("button", { name: "Save as collection" })).toBeNull();
    onlyType("Cards");
    fireEvent.change(search, { target: { value: "diff" } });
    await within(grid()).findByRole("row", { name: "Diff metric" });
    fireEvent.click(screen.getByRole("button", { name: "Save as collection" }));
    const dialog = within(screen.getByRole("dialog"));
    expect((dialog.getByLabelText("Name") as HTMLInputElement).value).toBe("diff");
    expect(dialog.getByText("diff type:card", { selector: "code" })).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Diff cards" } });
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Save" })));
    await expect.poll(async () => (await vault.collections()).map((c) => [c.name, c.query])).toEqual([["Diff cards", "diff type:card"]]);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The notice offers to open it.
    expect(await screen.findByText("Saved the collection “Diff cards”")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
  });

  it("draws 200 cards at a time", async () => {
    const seed: Record<string, string> = {};
    for (let i = 0; i < 450; i++) seed[`library/note-${i}.md`] = `---\ntitle: Note ${i}\n---\nBody ${i}.\n`;
    // The view alone: the shell's sidebar would list all 450 pages too.
    await useWorkspace.getState().connect({ client: new MemoryVault(seed) });
    await act(async () => {
      render(<LibraryView />);
    });
    expect(total()).toBe("450");
    expect(titles()).toHaveLength(200);
    fireEvent.click(screen.getByText("Show 200 more"));
    expect(titles()).toHaveLength(400);
    // Ctrl+A picks what is behind "Show more" as well.
    fireEvent.keyDown(grid(), { key: "a", ctrlKey: true });
    expect((await screen.findByRole("toolbar", { name: "Picked cards" })).textContent).toContain("450 picked");
    fireEvent.click(screen.getByText("Show 50 more"));
    expect(titles()).toHaveLength(450);
    expect(screen.queryByText(/Show \d+ more/)).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Picked cards" }).textContent).toContain("450 picked");
  });

  it("leaves Ctrl+F alone behind an open dialog and in a pane that is not in front", async () => {
    await useWorkspace.getState().connect({ client: new MemoryVault(SEED) });
    await act(async () => {
      render(
        <>
          <div className="kasten-pane">
            <LibraryView />
          </div>
          <div className="kasten-pane is-focused" />
        </>,
      );
    });
    const search = screen.getByRole("searchbox", { name: "Find a note" });
    search.blur();
    expect(fireEvent.keyDown(window, { key: "f", ctrlKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(search);
    // In front, it finds a card; behind a dialog, it does not.
    document.querySelectorAll(".kasten-pane")[0]!.classList.add("is-focused");
    document.querySelectorAll(".kasten-pane")[1]!.classList.remove("is-focused");
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    expect(fireEvent.keyDown(window, { key: "f", ctrlKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(search);
    dialog.remove();
    expect(fireEvent.keyDown(window, { key: "f", ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(search);
  });

  it("asks for the agent marks of the cards on show only, not of the whole vault", async () => {
    const seed: Record<string, string> = {};
    for (let i = 0; i < 450; i++) seed[`library/note-${i}.md`] = `---\ntitle: Note ${i}\n---\nBody ${i}.\n`;
    const vault = new MemoryVault(seed);
    const asked: string[][] = [];
    vault.agentMarked = async (paths) => {
      asked.push(paths);
      return [];
    };
    await useWorkspace.getState().connect({ client: vault });
    await act(async () => {
      render(<LibraryView />);
    });
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(Math.max(...asked.map((p) => p.length))).toBeLessThanOrEqual(200);
    // Showing more cards asks for the marks of the cards then on show.
    fireEvent.click(screen.getByText("Show 200 more"));
    await expect.poll(() => asked.at(-1)!.length, { timeout: 3000 }).toBe(400);
  });

  it("stars the cards with agent writing to review, asking once for all of them", async () => {
    const asked: string[][] = [];
    await openLibrary(SEED, (v) => {
      v.agentMarked = async (paths) => {
        asked.push(paths);
        return paths.filter((p) => p === "inbox/idea.md");
      };
    });
    const star = { name: "Agent writing to review" };
    expect(await within(card("An idea")).findByRole("img", star)).toBeTruthy();
    expect(within(card("Welcome")).queryByRole("img", star)).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("library/welcome.md");
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    const row = within(grid()).getByText("An idea").closest("tr")!;
    expect(within(row).getByRole("img", star)).toBeTruthy();
  });

  it("points an empty vault to quick capture", async () => {
    await openLibrary({});
    expect(screen.getByText("Every note you make shows here as a card.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^New note/ })).toBeTruthy();
  });
});
