// What a project's home shows under its line: the sections that are on, and
// the collections pinned to the project.

import "../dashboard/dashboard.css";

import type { NoteMeta } from "../../lib/vault/types";
import { PinnedSlot } from "../collections/PinnedSlot";
import { DashEmpty, DashGrid } from "../dashboard/DashCard";
import { PROJECT_SECTIONS, type ProjectSection as SectionId } from "./home";
import { ProjectSection } from "./ProjectSections";

export function HomeCards({ project, folder, sections }: { project: NoteMeta; folder: string; sections: readonly SectionId[] }) {
  const items = sections.map((id) => ({
    id,
    wide: PROJECT_SECTIONS.find((d) => d.id === id)?.wide ?? false,
    node: <ProjectSection id={id} project={project} folder={folder} />,
  }));
  return (
    <>
      {items.length > 0 ? <DashGrid items={items} /> : <DashEmpty>No sections are on. Customize turns some on.</DashEmpty>}
      <PinnedSlot scope={{ kind: "project", folder }} />
    </>
  );
}
