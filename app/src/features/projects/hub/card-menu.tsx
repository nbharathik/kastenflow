// The menu on a project's card or row: how to open it, its status and health,
// its place in the list, a new update, archive, and the trash, which stays in
// view at the foot. The same menu shows from the card's "…", a right-click and
// the menu key.

import type { ProjectSummary } from "../../../lib/vault/project-types";
import type { MenuEntry } from "../../../shell/Menu";
import { Icon, type IconName } from "../../../ui/Icon";
import { hiddenItem } from "../../hidden-from-ai/switch";
import { organiseItems } from "../../organise/menu";
import { publishItem } from "../../publish/request";
import { backItem } from "../back/request";
import { askToExport } from "../export/request";
import { saveSetupItem, talkItem } from "../home-menu";
import { changeProjectState } from "../state/state-actions";
import { stateItems } from "../state/StateChips";
import { healthOfProps, statusOfProps } from "../state/status";
import { reviewItems } from "../../review-screens/project/ProjectReviewMenu";
import { refOfSummary } from "../../review-screens/project/refs";
import { askToTrash } from "../trash/request";
import { archiveProject, openOverviewOf, openPageOf, pageOf, resumeFor, togglePin } from "./hub-actions";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export interface CardMenuContext {
  s: ProjectSummary;
  pinned: boolean;
  /** Moving a place earlier or later is allowed (a manual order, nothing filtered out). */
  earlier: boolean;
  later: boolean;
  /** The projects stand in a list: up and down, not left and right. */
  list: boolean;
  onShift(step: -1 | 1): void;
  /** Opens the list of tasks to pin as the project's next action. */
  onNextAction(s: ProjectSummary): void;
}

export function cardMenu({ s, pinned, earlier, later, list, onShift, onNextAction }: CardMenuContext): MenuEntry[] {
  const [earlierKey, laterKey] = list ? ["Alt+↑", "Alt+↓"] : ["Alt+←", "Alt+→"];
  const resume = resumeFor(s.folder);
  const page = pageOf(s);
  const current = { status: statusOfProps(page.props), health: healthOfProps(page.props) };
  return [
    { label: "Open", icon: icon("page"), hint: "Enter", onSelect: () => openPageOf(s) },
    { label: "Open in new tab", icon: icon("external"), hint: "Ctrl+click", onSelect: () => openPageOf(s, "tab") },
    { label: "Open to the right", icon: icon("split"), hint: "Ctrl+Alt+click", onSelect: () => openPageOf(s, "right") },
    { label: "Open overview", icon: icon("expand"), onSelect: () => openOverviewOf(s) },
    ...(resume.length > 0 ? ["divider" as const, ...resume.map((r) => ({ label: r.label, icon: icon("restore"), onSelect: r.run }))] : []),
    "divider",
    ...stateItems(current, (change) => void changeProjectState(page, change)),
    "divider",
    { label: pinned ? "Unpin" : "Pin to the top", icon: icon(pinned ? "pin-off" : "pin"), hint: "P", onSelect: () => togglePin(s.folder) },
    ...(earlier ? [{ label: "Move earlier", icon: icon("chevron-up"), hint: earlierKey, onSelect: () => onShift(-1) }] : []),
    ...(later ? [{ label: "Move later", icon: icon("chevron-down"), hint: laterKey, onSelect: () => onShift(1) }] : []),
    "divider",
    // The next action, the review days and a new update: the review pieces' own items.
    ...reviewItems(refOfSummary(s), () => onNextAction(s)),
    "divider",
    ...organiseItems(page),
    talkItem(page),
    // A copy of the project as a folder outside the vault: shown in a dialog before anything is written.
    publishItem(page, icon("globe")),
    ...backItem(s.folder),
    { label: "Export project…", icon: icon("upload"), onSelect: () => askToExport(s.folder) },
    saveSetupItem(s.folder),
    hiddenItem(s.path, s.title),
    s.archived
      ? { label: "Unarchive project", icon: icon("restore"), onSelect: () => void archiveProject(s, false) }
      : { label: "Archive project", icon: icon("archive"), onSelect: () => void archiveProject(s, true) },
    // Everything in the project goes: the window says what before it does.
    { foot: [{ label: "Move to Trash", icon: icon("trash"), danger: true, onSelect: () => askToTrash(s.path) }] },
  ];
}
