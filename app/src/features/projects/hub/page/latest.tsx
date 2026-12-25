// What a project holds that was worked on last, as a menu at its row: a page,
// a paper, a deck or a whiteboard opens straight from the list. And a page
// made from a line typed there.

import type { MenuEntry } from "../../../../shell/menu-types";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { lineIcon } from "../../../../ui/glyph";
import { useWorkspace } from "../../../workspace/store";
import { untouched } from "../../../workspace/undo";
import { agoShort } from "../hub-text";
import type { ProjectItem } from "./item";
import type { Since } from "./since";

/** How many it lists. */
export const LATEST = 5;
const ICONS: Readonly<Record<string, string>> = { board: lineIcon("board"), deck: lineIcon("present"), diagram: lineIcon("diagram") };

export function latestItems(item: ProjectItem, now: number): MenuEntry[] {
  // Where the person was comes first, whatever others changed since.
  const things = [...(item.last ? [item.last] : []), ...item.recent.filter((r) => r.path !== item.last?.path)].slice(0, LATEST);
  if (things.length === 0) return [{ heading: "Nothing in it yet" }];
  return [
    { heading: "Worked on last" },
    ...things.map((t) => ({
      id: t.path,
      label: t.title.trim() || "Untitled",
      icon: <IconOrEmoji icon={t.icon ?? ICONS[t.kind] ?? lineIcon("page")} />,
      hint: agoShort(t.modified, now),
      onSelect: () => useWorkspace.getState().openPath(t.path),
    })),
  ];
}

/** What others changed in a project since the person last looked, each with who did it. */
export const sinceItems = (since: Since | undefined): MenuEntry[] => [
  { heading: "Since you last looked" },
  ...(since?.list ?? []).slice(0, 12).map((c, i) => ({
    id: `${i} ${c.path}`,
    label: c.title,
    title: c.title,
    icon: <IconOrEmoji icon={c.icon ?? ICONS[c.kind] ?? lineIcon("page")} />,
    hint: c.agents.length > 0 ? `${c.did} by ${c.agents.join(", ")}` : c.did,
    onSelect: () => useWorkspace.getState().openPath(c.path),
  })),
];

/** Makes a page of that name in the project without leaving the list; false when it was refused (the notice says why). */
export async function namedPage(folder: string, words: string): Promise<boolean> {
  const title = words.replace(/\s+/g, " ").trim();
  if (!title) return false;
  const { create, toast } = useWorkspace.getState();
  const made = await create({ kind: "page", title, project: folder, template: null }, false);
  if (!made) return false;
  toast(`Made the page “${made.meta.title}”`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().trash(made.meta.path, false, say),
    fits: () => untouched(made),
  });
  return true;
}
