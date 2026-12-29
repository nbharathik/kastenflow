// What a project's empty page offers, in one line. Writing takes it away.

import type { NoteMeta } from "../../lib/vault/types";
import { NewProjectStart } from "./hub/NewProjectStart";

export function ProjectStart({ project }: { project: NoteMeta }) {
  return <NewProjectStart project={project} />;
}
