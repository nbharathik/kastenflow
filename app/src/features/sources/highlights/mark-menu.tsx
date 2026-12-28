// The menu of highlights: of one, or of all that are picked.

import type { HighlightColor } from "../../../lib/vault/types";
import type { MenuEntry, MenuItem } from "../../../shell/menu-types";
import { Icon, type IconName } from "../../../ui/Icon";
import { COLOR_NAMES, HIGHLIGHT_COLORS } from "../colors";
import { insertEntries } from "./insert-marks";
import { colourMarks, copyLink, copyMarks, makeCards, openCard, openMark, removeMarks } from "./mark-actions";
import type { Mark } from "./marks";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export const colourEntries = (marks: readonly Mark[], now: HighlightColor | null): MenuEntry[] =>
  HIGHLIGHT_COLORS.map((color) => ({ label: COLOR_NAMES[color], icon: <span className={`kasten-hls-dot is-${color}`} aria-hidden="true" />, checked: now === color, onSelect: () => void colourMarks(marks, color) }));

/** `onComment` opens the highlight's popup, where its comment is written; `select` begins picking in its list. */
export function markMenuItems(marks: readonly Mark[], onComment: (m: Mark) => void, select?: MenuItem): MenuEntry[] {
  const [only] = marks;
  if (!only) return [];
  const one = marks.length === 1;
  const bare = marks.filter((m) => !m.card);
  return [
    ...(one
      ? [
          { label: "Open", icon: icon("arrow-up-right"), hint: "Enter", onSelect: () => openMark(only) },
          { label: "Open beside", icon: icon("peek-side"), hint: "Space", onSelect: () => openMark(only, "peek-side") },
          "divider" as const,
          ...(select ? [select] : []),
          { label: only.comment ? "Edit the comment…" : "Comment…", icon: icon("chat"), onSelect: () => onComment(only) },
        ]
      : []),
    { label: "Colour", icon: icon("palette"), submenu: colourEntries(marks, marks.every((m) => m.color === only.color) ? only.color : null) },
    "divider",
    one && only.card ? { label: "Open its card", icon: icon("card"), onSelect: () => openCard(only) } : { label: one ? "Make card" : "Make cards", icon: icon("card"), disabled: bare.length === 0, onSelect: () => void makeCards(bare) },
    { label: "Insert into a page", icon: icon("move-to"), submenu: insertEntries(marks) },
    { label: "Copy text", icon: icon("copy"), onSelect: () => copyMarks(marks) },
    ...(one ? [{ label: "Copy link", icon: icon("link"), onSelect: () => copyLink(only) }] : []),
    { foot: [{ label: "Remove", icon: icon("trash"), hint: "Del", danger: true, onSelect: () => void removeMarks(marks) }] },
  ];
}
