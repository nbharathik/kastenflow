// The sections a project's overview has beyond those its page began with.
// They load together, the first time one of them is shown.

import type { NoteMeta } from "../../../lib/vault/types";
import type { ProjectSection } from "../home";
import type { ProjectParts } from "../project-data";
import { Activity } from "./Activity";
import { Find } from "./Find";
import { PageTree } from "./PageTree";
import { Diagrams, Pinned } from "./Pinned";
import { Progress, Upcoming } from "./Progress";
import { QuickAdd } from "./QuickAdd";
import { Status } from "./Status";

import "./overview-panel.css";

/** The sections that follow what the project holds. */
export type PartsSection = Extract<ProjectSection, "activity" | "find" | "diagrams">;
/** Those that do not, or that read the little they need themselves. */
export type OwnSection = Extract<ProjectSection, "status" | "progress" | "pinned" | "tree" | "add" | "upcoming">;

export function PartsPart({ id, project, folder, parts }: { id: PartsSection; project: NoteMeta; folder: string; parts: ProjectParts }) {
  if (id === "activity") return <Activity project={project} parts={parts} />;
  if (id === "find") return <Find parts={parts} folder={folder} />;
  return <Diagrams parts={parts} folder={folder} />;
}

export function OwnPart({ id, project, folder }: { id: OwnSection; project: NoteMeta; folder: string }) {
  switch (id) {
    case "status":
      return <Status project={project} />;
    case "progress":
      return <Progress folder={folder} />;
    case "pinned":
      return <Pinned project={project} />;
    case "tree":
      return <PageTree project={project} folder={folder} />;
    case "add":
      return <QuickAdd folder={folder} />;
    case "upcoming":
      return <Upcoming project={project} folder={folder} />;
  }
}
