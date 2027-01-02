// Home's parts as blocks of a page: what each says when it has nothing, the
// keys from one to the next, and the to-dos beside Today.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isoDay } from "../../lib/dates";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { HomePart } from "./HomePart";
import type { HomePartId } from "./parts";

const today = isoDay(new Date());
const PAGE = "library/home.md";

async function open(files: Record<string, string>, ...ids: HomePartId[]) {
  await act(async () => void (await useWorkspace.getState().connect({ client: new MemoryVault({ [PAGE]: "---\ntitle: Home\nprops:\n  home: true\n---\n", ...files }) })));
  return render(
    <div className="kasten-pane" data-focused="">
      <div className="ProseMirror">
        {ids.map((id) => (
          <HomePart key={id} id={id} page={PAGE} />
        ))}
      </div>
    </div>,
  );
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ homeSections: null, homeFilter: "all" });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a part of Home in a page", () => {
  it("shows what Home shows there, by the same name", async () => {
    await open({ "inbox/b.md": "---\ntitle: Look at this\ntype: card\n---\nB\n" }, "inbox");
    expect(await screen.findByText("Look at this")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Inbox" })).toBeTruthy();
  });

  it("says so in a line when there is nothing in it, once everything is read", async () => {
    await open({}, "favourites");
    const line = () => document.querySelector(".kasten-home-part-none");
    expect(line()).toBeNull();
    await expect.poll(() => line()?.textContent, { timeout: 5000 }).toMatch(/^Favourites /);
  });

  it("leaves out of the to-dos what Today beside them lists, as Home does", async () => {
    const files = { "library/list.md": `---\ntitle: List\n---\n- [ ] Pack the bags 📅 ${today}\n- [ ] Some day\n` };
    const alone = await open(files, "todo");
    expect(await screen.findByText("Pack the bags")).toBeTruthy();
    alone.unmount();
    await open(files, "schedule", "todo");
    // Each part draws once it has read its own: neither waits for the other.
    const [day, todos] = ["schedule", "todo"].map((id) => within(document.querySelector<HTMLElement>(`[data-section="${id}"]`)!)) as [ReturnType<typeof within>, ReturnType<typeof within>];
    expect(await day.findByText("Pack the bags")).toBeTruthy();
    expect(await todos.findByText("Some day")).toBeTruthy();
    expect(todos.queryByText("Pack the bags")).toBeNull();
  });

  it("goes with the arrows from one part to the next and back into the line at the top", async () => {
    await open({ "inbox/b.md": "---\ntitle: Look at this\ntype: card\n---\nB\n", "projects/p/_project.md": "---\ntitle: Trip\ntype: project\n---\n" }, "note", "inbox", "projects");
    await screen.findByText("Look at this");
    await screen.findByText("Trip");
    const box = screen.getByRole("textbox", { name: "Quick note" });
    box.focus();
    const seen: string[] = [];
    for (let i = 0; i < 2; i++) {
      fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
      seen.push(document.activeElement!.textContent!);
    }
    expect(seen[0]).toContain("Look at this");
    expect(seen[1]).toContain("Trip");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(box);
  });

  it("leaves the page's own keys alone while the focus is outside the parts", async () => {
    await open({ "inbox/b.md": "---\ntitle: Look at this\ntype: card\n---\nB\n" }, "note", "inbox");
    await screen.findByText("Look at this");
    const event = new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true });
    document.querySelector(".ProseMirror")!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });
});
