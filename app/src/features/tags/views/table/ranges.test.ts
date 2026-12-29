import { describe, expect, it } from "vitest";

import type { NoteMeta, PropDef } from "../../../../lib/vault/types";
import type { Column } from "./columns";
import { boxOf, clearChanges, copyCells, fillChanges, fillDownFrom, toHtml, toTsv } from "./ranges";
import { dropPlace } from "./useColumnDrag";

const note = (id: string, title: string, props: Record<string, unknown>): NoteMeta => ({ id, path: `library/${id}.md`, title, tags: ["task"], kind: "page", props, modified: 0 }) as unknown as NoteMeta;
const prop = (key: string, type: string): Column => ({ key, label: key, kind: "prop", type, def: { key, type, options: [] } as unknown as PropDef });
const COLUMNS: Column[] = [{ key: "title", label: "Title", kind: "title", type: "title", def: null }, prop("due", "date"), prop("labels", "multi_select"), prop("urgent", "checkbox"), prop("blocks", "relation"), prop("sum", "formula")];
const ROWS = [
  note("a", "First", { due: "2026-10-02T09:30:00+02:00", labels: ["ui", "core"], urgent: true, blocks: ["b"] }),
  note("b", "Second", { due: "2026-10-05" }),
  note("c", "Third\tcell", {}),
];
const box = (top: number, left: number, bottom: number, right: number) => boxOf({ row: top, col: left }, { row: bottom, col: right });

describe("copying a range", () => {
  it("gives dates as days, several values with commas, and linked pages by title", () => {
    expect(copyCells(box(1, 4, 0, 0), ROWS, COLUMNS, ROWS)).toEqual([
      ["First", "2026-10-02 09:30", "ui, core", "TRUE", "Second"],
      ["Second", "2026-10-05", "", "FALSE", ""],
    ]);
  });

  it("quotes what would break the text's cells, and escapes the table's", () => {
    expect(toTsv([["a", "b\tc"], ['"q"', "x\ny"]])).toBe('a\t"b\tc"\n"""q"""\t"x\ny"');
    expect(toHtml([["a<b", "1 & 2"]])).toBe("<table><tbody><tr><td>a&lt;b</td><td>1 &amp; 2</td></tr></tbody></table>");
  });
});

describe("changing a range", () => {
  it("clears properties that have a value, never titles or calculated cells", () => {
    expect(clearChanges(box(0, 0, 2, 5), ROWS, COLUMNS)).toEqual([
      { kind: "update_props", path: "library/a.md", props: { due: null, labels: null, urgent: null, blocks: null } },
      { kind: "update_props", path: "library/b.md", props: { due: null } },
    ]);
  });

  it("fills down, over and over, leaves a page out of its own links, and skips rows that hold the values", () => {
    expect(fillChanges(box(0, 2, 0, 4), 2, ROWS, COLUMNS)).toEqual([
      { kind: "update_props", path: "library/b.md", props: { labels: ["ui", "core"], urgent: true } },
      { kind: "update_props", path: "library/c.md", props: { labels: ["ui", "core"], urgent: true, blocks: ["b"] } },
    ]);
    const same = [note("x", "X", { urgent: true }), note("y", "Y", { urgent: true })];
    expect(fillChanges(box(0, 3, 0, 3), 1, same, COLUMNS)).toEqual([]);
  });

  it("knows where Ctrl+D fills from", () => {
    expect(fillDownFrom(box(1, 2, 4, 3))).toEqual({ box: { top: 1, bottom: 1, left: 2, right: 3 }, to: 4 });
    expect(fillDownFrom(box(3, 2, 3, 2))).toEqual({ box: { top: 2, bottom: 2, left: 2, right: 2 }, to: 3 });
    expect(fillDownFrom(box(0, 2, 0, 2))).toBeNull();
  });
});

describe("where a dragged column lands", () => {
  it("is the nearest edge, never before the title", () => {
    const widths = [300, 100, 100];
    expect(dropPlace(widths, 0)).toBe(1);
    expect(dropPlace(widths, 340)).toBe(1);
    expect(dropPlace(widths, 360)).toBe(2);
    expect(dropPlace(widths, 900)).toBe(3);
  });
});
