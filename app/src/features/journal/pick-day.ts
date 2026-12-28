// Going to a day of the journal, the vault's or a project's, in the tab you are in or as asked.

import { useWorkspace, type OpenHow } from "../workspace/store";
import { journalPath } from "./day-path";

export function pickDay(day: string, how?: OpenHow, project: string | null = null): void {
  useWorkspace.getState().go({ view: "journal", path: journalPath(day, project) }, how);
}
