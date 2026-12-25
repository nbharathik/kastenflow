// What a project's empty page offers: a setup to start from, or a layout for
// the page, while the project has nothing in it. Writing takes the line away.

import type { NoteMeta } from "../../lib/vault/types";
import { NewProjectStart } from "./hub/NewProjectStart";

export function ProjectStart({ project }: { project: NoteMeta }) {
  return <NewProjectStart project={project} />;
}
