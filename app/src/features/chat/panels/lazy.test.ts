// A5: no panel code loads until one is opened. What the page's button, the palette and the block menu import is
// only the list of open panels; the panels' view, the chat store and the chat's styles come with the lazy chunk.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const here = import.meta.dirname;
const source = (...path: string[]) => readFileSync(join(here, ...path), "utf8");
const importsOf = (text: string) => [...text.matchAll(/^import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]!);

describe("what loads at the start", () => {
  it("is the list of open panels, which imports no chat store, view or style", () => {
    const state = importsOf(source("state.ts"));
    expect(state.sort()).toEqual(["../../workspace/store", "zustand"]);
    const button = importsOf(source("AskAiButton.tsx"));
    expect(button.sort()).toEqual(["../../../lib/vault/types", "../../../ui/Icon", "./state"]);
  });

  it("is named by the shell only through a lazy import of the panels' view", () => {
    const shell = source("..", "..", "..", "shell", "AppShell.tsx");
    expect(shell).toContain('lazy(() => import("../features/chat/panels/AiPanels"))');
    // No other line of the shell imports the view, the thread or the styles.
    const eager = importsOf(shell).filter((path) => path.includes("chat/panels"));
    expect(eager).toEqual(["../features/chat/panels/state"]);
  });

  it("is named by the page's links, the palette and the top bar only through the list", () => {
    for (const file of [
      ["..", "..", "workspace", "page", "use-page-links.ts"],
      ["..", "..", "workspace", "overlays", "page-commands.ts"],
      ["..", "..", "..", "shell", "TopBar.tsx"],
    ]) {
      const eager = importsOf(source(...file)).filter((path) => path.includes("chat/panels"));
      expect(eager.every((path) => /panels\/(state|AskAiButton)$/.test(path)), file.join("/")).toBe(true);
    }
  });

  it("keeps the editor free of the chat: the block menu only calls what the page handed over", () => {
    const blockAsk = importsOf(source("..", "..", "pages", "editor", "menus", "block-ask.ts"));
    expect(blockAsk.every((path) => path.startsWith("@milkdown/"))).toBe(true);
  });
});

describe("what a closed panel costs", () => {
  it("is nothing drawn: the view is unmounted and only the saved thread stays", () => {
    const view = source("AiPanels.tsx");
    // A folded panel draws no messages, and the host draws nothing without a panel.
    expect(view).toContain("{!folded &&");
    expect(view).toContain("if (list.length === 0) return null;");
  });
});
