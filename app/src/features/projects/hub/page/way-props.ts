// What each way to look at the projects is given: list, cards, board and
// timeline are drawn from the same items, in the same order, and ask the page
// for the same things.

import type { MenuItem } from "../../../../shell/menu-types";
import type { OpenHow } from "../../../workspace/store";
import type { TaskKeys } from "../../tasks/model";
import type { ProjectItem } from "./item";

export type Way = "list" | "cards" | "board" | "timeline";
export type GroupBy = "status" | "tag" | "none";

export interface WayGroup {
  /** `group:active`, `tag:thesis`, `all`. */
  id: string;
  name: string;
  items: readonly ProjectItem[];
}

export interface HubActions {
  /** Opens the project's page. */
  open(folder: string, how?: OpenHow): void;
  /** The project's own menu, at a point; `from` is the button it was opened with. */
  menu(folder: string, at: { x: number; y: number }, from: HTMLElement | null, select?: MenuItem): void;
  /** Shows the project beside, or closes that. */
  peek(folder: string | null): void;
  /** Asks for a next step, a deadline or a status, at the project's row or card (`data-row` or `data-card`). */
  edit(folder: string, what: "step" | "day" | "status"): void;
  /** What comes next is the person's own doing: the new order shows at once, though the pointer is there. */
  moved(): void;
}

export interface WayProps {
  /** Every project shown, in order. */
  items: readonly ProjectItem[];
  /** The same in their groups; one group, `all`, where they are not grouped. */
  groups: readonly WayGroup[];
  group: GroupBy;
  today: string;
  now: number;
  /** How the vault's task tag says status and day. */
  keys: TaskKeys;
  /** The project shown beside, if any. */
  beside: string | null;
  actions: HubActions;
}
