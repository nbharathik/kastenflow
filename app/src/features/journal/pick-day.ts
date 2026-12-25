// Going to a day of the journal, in the tab you are in or as asked.

import { useWorkspace, type OpenHow } from "../workspace/store";
import { journalPath } from "./feed";

export function pickDay(day: string, how?: OpenHow): void {
  useWorkspace.getState().go({ view: "journal", path: journalPath(day) }, how);
}
