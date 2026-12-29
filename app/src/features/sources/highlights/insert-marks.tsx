// Picked highlights into a page, as quotations with where they are from and
// the way back to each: at the end of a page that is there, or in a new one.
// All of them are one change of the page.

import type { MenuEntry } from "../../../shell/menu-types";
import { Icon } from "../../../ui/Icon";
import { openPages, paperOf, quotationOf } from "../compare/insert-highlight";
import { quoteBlock, type PaperRef } from "../compare/pages";
import { titleOf } from "../../workspace/names";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { count } from "./cover";
import type { Mark } from "./marks";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The most pages the menu offers beside a new one. */
const OFFERED = 6;

async function blocksOf(marks: readonly Mark[]): Promise<string> {
  const papers = new Map<string, PaperRef>();
  const blocks: string[] = [];
  for (const m of marks) {
    if (m.kind === "page") blocks.push((await quotationOf({ kind: "page", note: m.path, highlight: m.highlight })).markdown);
    else {
      // The references are read once for each PDF, however many of its highlights go in.
      if (!papers.has(m.path)) papers.set(m.path, await paperOf(m.path));
      blocks.push(quoteBlock(papers.get(m.path)!, { ...m.highlight, text: m.text }));
    }
  }
  return blocks.join("\n");
}

const said = (marks: readonly Mark[]) => (marks.length === 1 ? "the quotation" : count(marks.length, "quotation"));

export async function insertInto(path: string, marks: readonly Mark[]): Promise<void> {
  const { client, toast, noteChanged, openPath } = useWorkspace.getState();
  if (!client) return;
  try {
    // What is typed in the page is written first, so the change is made on the page as it is.
    await flushPath(path);
    const saved = await client.append(path, await blocksOf(marks));
    noteChanged(saved.meta);
    takeIn(saved);
    toast(`Added ${said(marks)} to “${titleOf(saved.meta)}”`, { label: "Open", run: () => openPath(path) });
  } catch (err) {
    toast(message(err), "failed");
  }
}

export async function insertInNew(marks: readonly Mark[]): Promise<void> {
  const { create, toast, openRight } = useWorkspace.getState();
  const from = new Set(marks.map((m) => m.title));
  const made = await create({ kind: "page", title: from.size === 1 ? `Notes on ${marks[0]!.title}` : "Highlights", body: await blocksOf(marks) }, false);
  if (!made) return;
  openRight({ view: "page", path: made.meta.path });
  toast(`Made “${made.meta.title}” with ${said(marks)} in it`);
}

/** The pages highlights can go into: the ones open, then the ones opened last, then a new one. */
export function insertEntries(marks: readonly Mark[]): MenuEntry[] {
  const { notes, recent } = useWorkspace.getState();
  const from = new Set(marks.map((m) => m.path));
  const lately = recent.flatMap((path) => noteAt(notes, path) ?? []);
  const pages = [...new Map([...openPages(), ...lately].filter((n) => n.kind !== "template" && !from.has(n.path)).map((n) => [n.path, n])).values()].slice(0, OFFERED);
  return [
    ...pages.map((n) => ({ id: n.path, label: titleOf(n), title: titleOf(n), icon: <Icon name="page" className="size-4" />, onSelect: () => void insertInto(n.path, marks) })),
    ...(pages.length > 0 ? ["divider" as const] : []),
    { label: "A new page", icon: <Icon name="page-plus" className="size-4" />, onSelect: () => void insertInNew(marks) },
  ];
}
