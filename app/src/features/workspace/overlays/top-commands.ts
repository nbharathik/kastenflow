// Palette commands that add to the open page: an icon, a cover, a property or
// a tag at its top, and a page inside it. Its menu has the same under "Add".

import { addPageIn } from "../page/add-page";
import { addAtTop, hasTop, type TopPart } from "../page/at-top";
import { canHoldPages } from "../page/new-page-home";
import type { Command } from "./commands";
import { openNote } from "./needs";

const adds = (part: TopPart, label: string, words: string): Command => ({
  id: `add-${part}`,
  label,
  words,
  needs: "page",
  when: () => {
    const note = openNote();
    return note !== undefined && hasTop(note);
  },
  why: "A day of the journal has only its text",
  run: () => {
    const note = openNote();
    if (note) addAtTop(note.path, part);
  },
});

export const TOP_COMMANDS: Command[] = [
  adds("icon", "Add an icon to this page, or change it", "emoji symbol picture top"),
  adds("cover", "Add a cover to this page, or change it", "picture image banner header top"),
  adds("property", "Add a property to this page", "field value date status person frontmatter top"),
  adds("tag", "Add a tag to this page", "label hashtag category top"),
  {
    id: "add-sub-page",
    label: "Add a sub-page to this page",
    words: "new page inside under child nested",
    needs: "page",
    when: () => {
      const note = openNote();
      return note !== undefined && canHoldPages(note);
    },
    why: "Only a page or a project holds other pages",
    run: () => {
      const note = openNote();
      if (note) addPageIn(note);
    },
  },
];
