// A project's row of tabs over its journal, as over its other views. Loaded
// with the first project's day: the vault's journal has no such row.

import type { NoteMeta } from "../../../lib/vault/types";
import { ProjectTabs } from "../../projects/views/ProjectTabs";
import { TabsEnd } from "../../projects/views/TabsEnd";

export function JournalTabs({ project }: { project: NoteMeta }) {
  return <ProjectTabs project={project} current="journal" end={<TabsEnd project={project} />} />;
}
