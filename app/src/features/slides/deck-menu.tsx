import type { DeckInfo } from "../../lib/vault/types";
import type { MenuEntry, MenuItem } from "../../shell/menu-types";
import { Icon, type IconName } from "../../ui/Icon";
import { hiddenItem } from "../hidden-from-ai/switch";
import { publishItem } from "../publish/request";
import { exportDeck, presentDeckAt, rehearseDeck } from "./cards/deck-show";
import { talkDayItem } from "./talk-day/ask";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** A project a deck can be in. */
export interface ProjectChoice {
  key: string;
  title: string;
}

export interface DeckDeeds {
  open(how: "here" | "tab"): void;
  beside(): void;
  notes(): void;
  star(): void;
  rename(): void;
  duplicate(): void;
  /** To a project, or with null out of any. */
  move(project: string | null, where: string): void;
  trash(): void;
}

/** What can be done with one deck, from its "more" button, a right-click or the menu key. */
export function deckMenu(info: DeckInfo, { starred, hasNotes, projects, select }: { starred: boolean; hasNotes: boolean; projects: readonly ProjectChoice[]; select?: MenuItem }, deeds: DeckDeeds): MenuEntry[] {
  const inOne = info.project ?? null;
  return [
    { label: "Open", icon: icon("present"), hint: "Enter", onSelect: () => deeds.open("here") },
    { label: "Open in new tab", icon: icon("external"), hint: "Ctrl+click", onSelect: () => deeds.open("tab") },
    { label: "Open beside", icon: icon("split"), onSelect: deeds.beside },
    { label: hasNotes ? "Deck notes" : "Start deck notes", icon: icon("notebook"), onSelect: deeds.notes },
    "divider",
    ...(select ? [select] : []),
    ...(info.problem
      ? []
      : ([
          { label: "Present", icon: icon("present"), hint: "P", onSelect: () => void presentDeckAt(info.path) },
          { label: "Rehearse", icon: icon("clock"), hint: "R", onSelect: () => void rehearseDeck(info.path) },
          {
            label: "Export",
            icon: icon("download"),
            submenu: [
              { label: "As PDF", onSelect: () => void exportDeck(info, "pdf") },
              { label: "As PowerPoint", onSelect: () => void exportDeck(info, "pptx") },
            ],
          },
          "divider",
        ] satisfies MenuEntry[])),
    { label: starred ? "Remove from Favourites" : "Add to Favourites", icon: icon("star"), onSelect: deeds.star },
    { label: "Rename", icon: icon("edit"), onSelect: deeds.rename },
    { label: "Duplicate", icon: icon("copy"), onSelect: deeds.duplicate },
    talkDayItem(info, icon("calendar")),
    publishItem({ path: info.path, kind: "deck", title: info.title }, icon("globe")),
    hiddenItem(info.path, info.title),
    ...(projects.length > 0
      ? [
          {
            label: "Move to project",
            icon: icon("move-to"),
            submenu: [
              { label: "No project", id: "none", checked: inOne === null, onSelect: () => deeds.move(null, "") },
              ...projects.map(({ key, title }) => ({ label: title, id: key, title, checked: inOne === key, onSelect: () => deeds.move(key, title) })),
            ],
          },
        ]
      : []),
    "divider",
    { label: "Move to Trash", icon: icon("trash"), hint: "Del", danger: true, onSelect: deeds.trash },
  ];
}
