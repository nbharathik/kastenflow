import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { undoLast } from "../../workspace/undo";
import { openWithPanel, toasts } from "../test-page";
import { useLinksView } from "./links-view";

const SEED = {
  "library/welcome.md": "---\ntitle: Welcome\n---\nHello\n",
  "library/linked.md": "---\ntitle: Linked\n---\nStart at [[Welcome]] today.\n",
  "library/mention.md": "---\ntitle: Mention\nupdated: 2026-09-23T08:00:00Z\n---\nSay `Welcome` and welcome everyone.\n",
  "library/other.md": "---\ntitle: Other\n---\nWelcome back.\n",
  "projects/trip/boards/plan.canvas": JSON.stringify({ nodes: [{ id: "n1", type: "file", file: "library/welcome.md", x: 0, y: 0, width: 320, height: 180 }], edges: [], "x-kasten": { title: "Trip plan" } }),
  "library/empty.canvas": JSON.stringify({ nodes: [], edges: [] }),
};

let vault: MemoryVault;
const text = async (path: string) => (await vault.read(path)).text;

beforeEach(() => {
  localStorage.clear();
  useLinksView.setState({ filter: "all", graphs: [] });
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

type Group = ReturnType<typeof within<typeof import("@testing-library/react").queries>>;
const linksOf = async (panel: HTMLElement): Promise<Group> => within(await within(panel).findByRole("region", { name: "Links" }));
/** The rows' titles, in order. */
const titles = (group: Group) => group.queryAllByRole("row").map((row) => row.querySelector(".ui-row-title")!.textContent);
const rowOf = (group: Group, title: string) => group.getAllByRole("row").find((row) => row.querySelector(".ui-row-title")!.textContent === title)!;
/** Presses a button. What it changes is drawn a moment later where the list has only just come, so it is waited for. */
const pick = (group: Group, name: string) => fireEvent.click(group.getByRole("button", { name }));

describe("the panel's links", () => {
  it("are one list, what links here first, and narrow to one kind", async () => {
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    expect(titles(links)).toEqual(["Linked", "Trip plan", "Mention", "Other"]);
    expect(rowOf(links, "Trip plan").textContent).toContain("1 thing on it");
    pick(links, "Mentions");
    await expect.poll(() => titles(links)).toEqual(["Mention", "Other"]);
    pick(links, "Whiteboards");
    await expect.poll(() => titles(links)).toEqual(["Trip plan"]);
    expect(links.queryByRole("button", { name: "From this page" })).toBeNull();
    fireEvent.click(rowOf(links, "Trip plan"));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "projects/trip/boards/plan.canvas" });
  });

  it("are not there for a page without any", async () => {
    vault = new MemoryVault({ "library/alone.md": "---\ntitle: Alone\n---\nHello\n" });
    const { panel } = await openWithPanel(vault, "library/alone.md", "details");
    await act(async () => void (await new Promise((done) => setTimeout(done, 800))));
    expect(within(panel).queryByRole("region", { name: "Links" })).toBeNull();
    expect(within(panel).queryByRole("region", { name: "Similar notes" })).toBeNull();
  });

  it("have the notes relating to this one through a property", async () => {
    vault = new MemoryVault({
      ...SEED,
      "library/welcome.md": "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Welcome\n---\nHello\n",
      "tags/paper.yaml": "name: paper\nproperties:\n  - {key: related, type: relation}\n",
      "library/by-id.md": "---\ntitle: Paper by id\ntags: [paper]\nprops:\n  related: [01K5Y2WE1C0MEPAGE000000001]\n---\nBody\n",
      "library/by-title.md": "---\ntitle: Paper by title\ntags: [paper]\nprops:\n  related: [\"[[Welcome]]\"]\n---\nBody\n",
    });
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    pick(links, "To this page");
    await expect.poll(() => titles(links)).not.toContain("Mention");
    expect(titles(links)).toEqual(expect.arrayContaining(["Linked", "Paper by id", "Paper by title"]));
    expect(rowOf(links, "Paper by id").textContent).toContain("through related");
    fireEvent.click(rowOf(links, "Paper by title"));
    expect(useWorkspace.getState().place.path).toBe("library/by-title.md");
  });

  it("have similar notes under a filter of their own, with the words they share, and open one on the side stack", async () => {
    vault = new MemoryVault({
      "library/starter.md": "---\ntitle: Sourdough starter\n---\nFeed the sourdough starter with rye flour every morning.\n",
      "library/bread.md": "---\ntitle: Baking bread\n---\nSourdough bread needs an active starter and flour.\n",
      "library/rye.md": "---\ntitle: Rye flour\n---\nThe [[Sourdough starter]] likes rye flour best.\n",
      "library/garden.md": "---\ntitle: Garden plan\n---\nPlant tomatoes in spring.\n",
      "library/music.md": "---\ntitle: Music\n---\nScales and chords.\n",
      "library/books.md": "---\ntitle: Books\n---\nNovels to read.\n",
    });
    const { panel } = await openWithPanel(vault, "library/starter.md", "details");
    const links = await linksOf(panel);
    const similar = await links.findByRole("button", { name: "Similar" }, { timeout: 5_000 });
    expect(titles(links)).toEqual(["Rye flour"]);
    fireEvent.click(similar);
    await expect.poll(() => titles(links)).toEqual(["Rye flour", "Baking bread"]);
    expect(rowOf(links, "Rye flour").textContent).toContain("linked");
    expect(rowOf(links, "Baking bread").textContent).toContain("shares sourdough, starter");
    fireEvent.click(rowOf(links, "Baking bread"), { shiftKey: true });
    expect(useWorkspace.getState().stack).toContain("library/bread.md");
  });

  it("show the words round a link, and open its page in place or in a new tab", async () => {
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    const linked = rowOf(links, "Linked");
    expect(linked.textContent).toContain("Start at Welcome today.");
    expect(linked.querySelector("mark")!.textContent).toBe("Welcome");
    fireEvent.click(linked);
    expect(useWorkspace.getState().place.path).toBe("library/linked.md");
  });

  it("say where a page lives when another shares its title", async () => {
    vault = new MemoryVault({
      ...SEED,
      "projects/trip/_project.md": "---\ntitle: Trip\ntype: project\n---\n",
      "projects/trip/pages/linked.md": "---\ntitle: Linked\n---\nSee [[library/welcome|Welcome]].\n",
    });
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    pick(links, "To this page");
    await expect.poll(() => titles(links)).toEqual(["Linked", "Linked"]);
    const lines = links.getAllByRole("row").map((row) => row.querySelector(".ui-row-detail")!.textContent);
    expect(lines).toContainEqual(expect.stringMatching(/^Trip · /));
    expect(lines).toContainEqual(expect.stringMatching(/^Pages · /));
  });

  it("have one row for a page linked both ways", async () => {
    vault = new MemoryVault({ ...SEED, "library/welcome.md": "---\ntitle: Welcome\n---\nSee [[Linked]].\n" });
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    expect(titles(links).filter((t) => t === "Linked")).toHaveLength(1);
    expect(within(rowOf(links, "Linked")).getByRole("img", { name: "Links both ways" })).toBeTruthy();
    for (const side of ["To this page", "From this page"]) {
      pick(links, side);
      await expect.poll(() => links.getByRole("button", { name: side }).getAttribute("aria-pressed")).toBe("true");
      expect(titles(links)).toEqual(["Linked"]);
    }
  });

  it("link a mention, keeping the text as written, and take it back", async () => {
    const before = await text("library/mention.md");
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    await act(async () => fireEvent.click(links.getByRole("button", { name: "Link it in Mention" })));
    // The code span is left alone; the plain mention becomes an aliased link.
    await expect.poll(() => text("library/mention.md")).toContain("Say `Welcome` and [[Welcome|welcome]] everyone.\n");
    expect(await text("library/mention.md")).toContain("title: Mention\n");
    await expect.poll(toasts).toContain("Linked “Welcome” in “Mention”");
    // It now links here, and is no longer a mention.
    await expect.poll(() => links.queryByRole("button", { name: "Link it in Mention" })).toBeNull();
    pick(links, "To this page");
    expect(titles(links)).toContain("Mention");

    await act(undoLast);
    const body = (all: string) => all.slice(all.lastIndexOf("---\n"));
    expect(body(await text("library/mention.md"))).toBe(body(before));
  });

  it("leave a page alone that was written in since its mention was linked", async () => {
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    await act(async () => fireEvent.click(links.getByRole("button", { name: "Link it in Other" })));
    await expect.poll(toasts).toContain("Linked “Welcome” in “Other”");
    const linked = await vault.read("library/other.md");
    await vault.saveBody("library/other.md", "[[Welcome]] back.\nMore.\n", linked.hash);
    await act(undoLast);
    expect(await text("library/other.md")).toContain("[[Welcome]] back.\nMore.\n");
  });

  it("link every mention from the menu, and take all of it back", async () => {
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    pick(links, "More for Links");
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name: "Link all 2 mentions" })));
    await expect.poll(() => text("library/other.md")).toContain("[[Welcome]] back.\n");
    expect(await text("library/mention.md")).toContain("[[Welcome|welcome]]");
    await expect.poll(toasts).toContain("Linked 2 mentions");
    await expect.poll(() => links.queryByRole("button", { name: "Mentions" })).toBeNull();
    await act(undoLast);
    expect(await text("library/other.md")).toContain("\nWelcome back.\n");
    expect(await text("library/mention.md")).not.toContain("[[");
  });

  it("have the pages this one links to, and make a missing one", async () => {
    vault = new MemoryVault({ ...SEED, "library/linked.md": "---\ntitle: Linked\n---\nStart at [[Welcome]], then [[Packing list]].\n" });
    const { panel } = await openWithPanel(vault, "library/linked.md", "details");
    const links = await linksOf(panel);
    expect(titles(links)).toEqual(expect.arrayContaining(["Welcome", "Packing list"]));
    expect(rowOf(links, "Packing list").textContent).toContain("No page has this name yet");
    await act(async () => fireEvent.click(links.getByRole("button", { name: "Create Packing list" })));
    expect((await vault.list()).some((n) => n.title === "Packing list")).toBe(true);
  });

  it("show the first twelve of many until all are asked for", async () => {
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`library/n${i}.md`, `---\ntitle: Note ${i}\n---\nSee [[Welcome]].\n`]));
    vault = new MemoryVault({ "library/welcome.md": SEED["library/welcome.md"], ...many });
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    expect(titles(links)).toHaveLength(12);
    pick(links, "Show all 40");
    await expect.poll(() => titles(links)).toHaveLength(40);
  });

  it("draw the graph only when it is asked for", async () => {
    const { panel } = await openWithPanel(vault, "library/welcome.md", "details");
    const links = await linksOf(panel);
    expect(links.queryByRole("region", { name: "Local graph" })).toBeNull();
    pick(links, "Show the graph");
    expect(await links.findByRole("region", { name: "Local graph" }, { timeout: 10_000 })).toBeTruthy();
  });
});
