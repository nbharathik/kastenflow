// What a project's empty page offers: a setup to start from while the project
// has nothing in it, and a layout for its page. Writing takes both away.

import type { NoteMeta } from "../../lib/vault/types";
import { NewProjectStart } from "./hub/NewProjectStart";
import { LayoutHint } from "./layouts/LayoutPicker";

export function ProjectStart({ project }: { project: NoteMeta }) {
  return (
    <>
      <NewProjectStart project={project} />
      {!project.locked && <LayoutHint project={project} />}
    </>
  );
}
