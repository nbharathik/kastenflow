// The menu on a project's card or row: how to open it, its status and health,
// its place in the list, a new update, archive, and the trash, which stays in
// view at the foot. The same menu shows from the card's "…", a right-click and
// the menu key.

import type { ProjectSummary } from "../../../lib/vault/project-types";
import type { MenuEntry, MenuItem } from "../../../shell/menu-types";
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
import type { TaskItem, TaskKeys } from "../tasks/model";
import { askToPause } from "./page/pause";
import { addPage, tickStep } from "./page/step-actions";
import type { HubActions } from "./page/way-props";
import { archiveProject, openOverviewOf, openPageOf, pageOf, resumeFor, togglePin } from "./hub-actions";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

export interface CardMenuContext {
  s: ProjectSummary;
  /** "Select", from the list or the cards it stands in. */
  select?: MenuItem | undefined;
  pinned: boolean;
  /** Moving a place earlier or later is allowed (a manual order, nothing filtered out). */
  earlier: boolean;
  later: boolean;
  /** The projects stand in a list: up and down, not left and right. */
  list: boolean;
  onShift(step: -1 | 1): void;
  /** Its next step, and how the vault's tasks say what is done. */
  next: TaskItem | null;
  keys: TaskKeys;
  actions: HubActions;
  /** Lists what was worked on last in it. */
  onLatest(): void;
  /** Opens the list of tasks to pin as the project's next action. */
  onNextAction(s: ProjectSummary): void;
}

export function cardMenu({ s, select, next, keys, pinned, earlier, later, list, onShift, onNextAction, onLatest, actions }: CardMenuContext): MenuEntry[] {
  const [earlierKey, laterKey] = list ? ["Alt+↑", "Alt+↓"] : ["Alt+←", "Alt+→"];
  const resume = resumeFor(s.folder);
  const page = pageOf(s);
  const current = { status: statusOfProps(page.props), health: healthOfProps(page.props) };
  return [
    { label: "Open", icon: icon("page"), hint: "Enter", onSelect: () => openPageOf(s) },
    { label: "Open in new tab", icon: icon("external"), hint: "Ctrl+click", onSelect: () => openPageOf(s, "tab") },
    { label: "Open to the right", icon: icon("split"), hint: "Ctrl+Alt+click", onSelect: () => openPageOf(s, "right") },
    { label: "Look beside", icon: icon("panel"), hint: "Space", onSelect: () => actions.peek(s.folder) },
    { label: "Worked on last…", icon: icon("clock"), hint: "O", onSelect: onLatest },
    { label: "Open overview", icon: icon("expand"), onSelect: () => openOverviewOf(s) },
    ...(resume.length > 0 ? ["divider" as const, ...resume.map((r) => ({ label: r.label, icon: icon("restore"), onSelect: r.run }))] : []),
    "divider",
    ...(select ? [select] : []),
    ...(next ? [{ label: "Tick the next step", title: `Tick “${next.title}”`, icon: icon("check"), hint: "T", onSelect: () => void tickStep(next, keys) }] : []),
    { label: "Add a to-do", icon: icon("plus"), hint: "A", onSelect: () => actions.edit(s.folder, "step") },
    { label: "New page in it", icon: icon("page"), hint: "N", onSelect: () => addPage(s.folder) },
    { label: "Deadline…", icon: icon("calendar"), hint: "D", onSelect: () => actions.edit(s.folder, "day") },
    "divider",
    ...stateItems(current, (change) => void changeProjectState(page, change)),
    { label: current.status === "Paused" ? "Change the pause…" : "Pause until…", title: "Until a day it comes back by itself, and for what", icon: icon("clock"), onSelect: () => askToPause(page) },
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
