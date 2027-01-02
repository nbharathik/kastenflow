// What stands below a page's text: its sub-pages right under it, then the space
// where a click writes on, and on a day of the journal what else happened, at
// the bottom of the pane when the day is short. jsdom lays nothing out, so the
// placement is checked in the markup and in the stylesheet; the layout itself
// is seen in the browser preview.

import { act, cleanup, render, screen } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AppShell } from "../../../shell/AppShell";
import { useShell } from "../../../lib/store";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { derive } from "../store-layout";
import { initialLayout } from "../tabs";

/** The app's sources; the tests run from `app/`. */
const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => existsSync(join(dir, "main.tsx")))!;
const css = readFileSync(join(SRC, "features/workspace/page/note-page.css"), "utf8");
/** The declarations of the top-level rule whose selector is `selector`, up to any rule nested in it. */
const rule = (selector: string) => css.match(new RegExp(`^${selector.replace(/[.()[\]:,]/g, "\\$&")}\\s*\\{([^{}]*)`, "m"))?.[1] ?? "";

describe("below the text of a page", () => {
  beforeEach(() => {
    localStorage.clear();
    useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), recent: [], toasts: [] });
    useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, panels: [] });
  });
  afterEach(cleanup);

  async function open(files: Record<string, string> = {}) {
    const vault = new MemoryVault({ "library/essay.md": "---\nid: essay-1\ntitle: Essay\n---\n", ...files });
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    act(() => useWorkspace.getState().openPath("library/essay.md"));
    await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 });
    return document.querySelector<HTMLElement>(".kasten-page-body")!;
  }

  it("come its sub-pages, then the space where a click writes on", async () => {
    const body = await open({ "library/part.md": "---\nid: part-1\ntitle: Part one\nparent: essay-1\n---\n" });
    const tail = body.lastElementChild as HTMLElement;
    expect(tail.classList.contains("kasten-page-tail")).toBe(true);
    expect(tail.previousElementSibling).toBe(screen.getByRole("region", { name: "Sub-pages" }));
    expect(tail.previousElementSibling?.textContent?.trim()).toBe("Part one");
    // The body is the page's own column, directly in the pane that scrolls.
    expect(body.parentElement?.classList.contains("kasten-page-main")).toBe(true);
    expect(body.closest(".kasten-page")?.classList.contains("is-compact")).toBe(false);
  });

  it("is nothing else: no details and no row for a new page", async () => {
    const body = await open();
    expect(body.lastElementChild?.classList.contains("kasten-page-tail")).toBe(true);
    expect(body.querySelector("footer, section[aria-label]")).toBeNull();
  });
});

describe("the footer's styles", () => {
  it("make the pane a column, the body fill what the header leaves, and the footer take the room left over", () => {
    const column = ".kasten-page:not(.is-compact, .is-headless)";
    // Only a page with a pane of its own: not a side stack card or a journal day.
    expect(css).toContain(`${column} {`);
    const block = css.slice(css.indexOf(`${column} {`), css.indexOf("/* Below the page"));
    expect(block).toMatch(/& \.kasten-page-main \{[^}]*display: flex;[^}]*flex-direction: column;/);
    expect(block).toMatch(/& \.kasten-page-main > \.kasten-page-body \{[^}]*flex: 1 0 auto;[^}]*flex-direction: column;/);
    expect(block).toMatch(/& \.kasten-page-footer \{[^}]*margin-top: auto;/);
    // Nothing above or inside the body shrinks to make room.
    expect(block).toMatch(/& \.kasten-page-main > \* \{[^}]*flex-shrink: 0;/);
    expect(block).toMatch(/& \.kasten-page-body > \* \{[^}]*flex-shrink: 0;/);
  });

  it("leave about 48px under the footer rather than a third of the window", () => {
    const footer = rule(".kasten-page-footer");
    expect(footer).toContain("padding: 14px 0 48px;");
    expect(css).not.toContain("30vh");
  });

  it("leave the space below the text as it was", () => {
    expect(rule(".kasten-page-tail")).toMatch(/height: 120px;/);
  });
});
