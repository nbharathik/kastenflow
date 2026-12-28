// A project's home: a dashboard at the top of its project page, above the
// page's own text and under a line like those of the page's properties and
// tags. Folded or open the line stays where it is. Each project picks and
// orders its sections (Customize), folds the home away for a while, or hides
// it for good (its `home` property; the page menu shows it again).

import { useEffect } from "react";

import { FoldBox } from "../../lib/FoldBox";
import { lazyNow } from "../../lib/lazy-now";
import type { NoteMeta } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Customize } from "../dashboard/Customize";
import { HeadLine } from "../workspace/page/HeadLine";
import { foldHome, useBareProject, useHomeAsked, useHomeFolded } from "./home-fold";
import { PROJECT_DEFAULT, PROJECT_SECTIONS, projectHome, type ProjectHomeSettings } from "./home";
import { HomeSkeleton } from "./HomeSkeleton";

/** The sections and what they read; a home that is folded loads none of it. */
const HomeCards = lazyNow(() => import("./HomeCards").then((m) => m.HomeCards));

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
  // On an empty project's page it is one of the things to start from (hub/NewProjectStart.tsx).
  if (!settings.shown || !folder || away || (bare && folded)) return null;
  const save = (next: ProjectHomeSettings) => import("./home-actions").then((m) => m.saveHome(project, next));
  return (
    <FoldBox as="section" open={!folded} className="kasten-project-home" aria-label="Project home">
      <HeadLine
        icon="dashboard"
        name="Project home"
        open={!folded}
        onFold={() => foldHome(folder, !folded)}
        end={
          !folded && (
            <Customize
              label="Project home"
              defs={PROJECT_SECTIONS}
              sections={settings.sections}
              defaults={PROJECT_DEFAULT}
              onChange={(sections) => save({ shown: true, sections })}
              extra={
                <button type="button" className="ui-btn is-quiet is-sm" onClick={() => void save({ ...settings, shown: false })}>
                  <Icon name="eye-off" className="size-[14px]" />
                  Hide for this project
                </button>
              }
            />
          )
        }
      />
      {!folded && (
        <div data-fold-body="" className="kasten-project-home-body">
          <HomeCards waiting={<HomeSkeleton />} project={project} folder={folder} sections={settings.sections} />
        </div>
      )}
    </FoldBox>
  );
}
