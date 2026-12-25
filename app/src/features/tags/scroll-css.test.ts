// Tables scroll sideways inside their own box and let the wheel reach the page.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => {
  try {
    readFileSync(join(dir, "main.tsx"));
    return true;
  } catch {
    return false;
  }
})!;
const css = (path: string) => readFileSync(join(root, path), "utf8");

describe("table scrolling css", () => {
  it("keeps the wheel's vertical scroll reaching the page", () => {
    for (const path of ["features/tags/views/table/table.css", "features/tags/views/kanban/board.css"]) {
      expect(css(path)).toMatch(/overscroll-behavior-x:\s*contain/);
      expect(css(path)).not.toMatch(/overscroll-behavior:\s*contain/);
    }
  });

  // The page editor has a rule for `[data-dragging] ::selection`, for anything inside: the browser then looks at the
  // style of every element under whatever takes that name.
  it("marks a board and a timeline that carry something with a name of their own", () => {
    for (const path of ["kanban/use-drag.ts", "kanban/board.css", "kanban/cards.css", "timeline/use-bar-drag.ts", "timeline/timeline.css"]) {
      expect(css(`features/tags/views/${path}`)).toContain("data-carrying");
      expect(css(`features/tags/views/${path}`)).not.toContain("data-dragging");
    }
  });

  it("scrolls a markdown table sideways in a box of its own", () => {
    const text = css("features/pages/editor/tables/table.css");
    expect(text).toMatch(/\.kasten-page-table-scroll\s*\{[^}]*overflow-x:\s*auto/);
    expect(text).not.toMatch(/table-layout:\s*fixed/);
  });

  it("lays out an embedded database as one in a tab, not as text being written", () => {
    const text = css("features/pages/editor/blocks/database-embed.css");
    expect(text).toMatch(/\.kasten-db-embed-body\s*\{[^}]*line-break:\s*auto;[^}]*overflow-wrap:\s*normal;/);
  });

  it("gives an embedded database a definite height", () => {
    const text = css("features/pages/editor/blocks/database-embed.css");
    expect(text).toMatch(/\.kasten-db-embed-body\s*\{[^}]*\n\s*height:\s*min\(/);
    expect(text).toMatch(/&\s*>\s*\.kasten-tagdb\s*\{[^}]*height:\s*100%/);
  });
});
