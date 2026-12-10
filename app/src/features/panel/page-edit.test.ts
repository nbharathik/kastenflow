// A change the panel makes to the open note's properties waits for what the person just typed: the typing is handed to the session
// first, then written, and only then does the change go to the vault, so the page is never rebuilt without it.

import { afterEach, describe, expect, it, vi } from "vitest";

import { registerPage, setPagePass } from "../workspace/page/open-page";
import type { PageSession } from "../workspace/page/page-session";
import { editFrontmatter, type PanelPage } from "./page-edit";

let forget: (() => void) | null = null;
afterEach(() => forget?.());

describe("changing the properties of an open page", () => {
  it("hands over the latest typing before it writes, and writes before the vault changes", async () => {
    const order: string[] = [];
    const session = {
      path: "a.md",
      flush: vi.fn(async () => void order.push("flush")),
      adopt: vi.fn(() => true),
    } as unknown as PageSession;
    forget = registerPage(session, () => {}, () => {});
    setPagePass(session, () => void order.push("pass"));
    const note = { meta: { path: "a.md" }, body: "" } as never;
    const page = { client: {}, session, onReload: vi.fn() } as unknown as PanelPage;
    const result = await editFrontmatter(page, async () => {
      order.push("edit");
      return note;
    });
    expect(result).toBe(note);
    expect(order).toEqual(["pass", "flush", "edit"]);
  });
});
