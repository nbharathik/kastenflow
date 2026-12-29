// Palette commands that put something at the top of the open page: an icon, a
// cover, a property or a tag. The page's menu has the same under "Add".

import { addAtTop, hasTop, type TopPart } from "../page/at-top";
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
];
