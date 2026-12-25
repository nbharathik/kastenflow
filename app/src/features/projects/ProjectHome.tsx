// A project's home: a dashboard at the top of its project page,
// above the page's own text. Each project picks and orders its sections
// (Customize), folds the home away for a while, or hides it for good (its
// `home` property; the page menu shows it again).

import "../dashboard/dashboard.css";

import { useEffect } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { PinnedSlot } from "../collections/PinnedSlot";
import { Customize } from "../dashboard/Customize";
import { DashEmpty, DashGrid } from "../dashboard/DashCard";
import { howFrom } from "../workspace/store";
import { foldHome, pressFoldHome, useBareProject, useHomeAsked, useHomeFolded } from "./home-fold";
import { PROJECT_DEFAULT, PROJECT_SECTIONS, projectHome } from "./home";
import { saveHome } from "./home-actions";
import { openOverview } from "./overview/open";
import { openProjectIn } from "./panel/open";
import { ProjectSection } from "./ProjectSections";

export function ProjectHome({ project }: { project: NoteMeta }) {
  const folder = project.project ?? "";
  const folded = useHomeFolded(folder);
  const settings = projectHome(project.props);
  const bare = useBareProject(project);
  const asked = useHomeAsked(folder);
  const away = settings.shown && bare && !asked && folder !== "";
  // Kept folded once there is something in it: it does not come in above the words being written.
  useEffect(() => {
    if (away && !folded) foldHome(folder, true);
  }, [away, folded, folder]);
  // Folded, its toggle is in the line above (PropertiesFold.tsx).
  if (!settings.shown || !folder || folded || away) return null;
  const items = settings.sections.map((id) => ({
    id,
    wide: PROJECT_SECTIONS.find((d) => d.id === id)?.wide ?? false,
    node: <ProjectSection id={id} project={project} folder={folder} />,
  }));
  return (
    <section className="kasten-project-home" aria-label="Project home">
      <div className="kasten-dash-bar">
        <button type="button" className="kasten-dash-fold" aria-expanded="true" onClick={(event) => pressFoldHome(folder, true, event.currentTarget)}>
          <Icon name="chevron-down" className="size-[14px]" />
          <Icon name="dashboard" className="size-[15px]" />
          Project home
        </button>
        <span className="flex-1" />
        <IconButton icon="panel" size="sm" label="Open in the panel" title="Open the project overview in the panel" onClick={() => openProjectIn(project, "panel")} />
        <IconButton icon="expand" size="sm" label="Open overview" title="Open the project overview full size" onClick={(event) => openOverview(project, howFrom(event))} />
        <Customize
          label="Project home"
          defs={PROJECT_SECTIONS}
          sections={settings.sections}
          defaults={PROJECT_DEFAULT}
          onChange={(sections) => void saveHome(project, { shown: true, sections })}
          extra={
            <button type="button" className="ui-btn is-quiet is-sm" onClick={() => void saveHome(project, { ...settings, shown: false })}>
              <Icon name="eye-off" className="size-[14px]" />
              Hide for this project
            </button>
          }
        />
      </div>
      {items.length > 0 ? <DashGrid items={items} /> : <DashEmpty>No sections are on. Customize turns some on.</DashEmpty>}
      <PinnedSlot scope={{ kind: "project", folder }} />
    </section>
  );
}
