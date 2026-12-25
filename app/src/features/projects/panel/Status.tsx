// The Status section: how the project stands, in its state and in a sentence,
// what it does next and when it was last reviewed, each changed where it is read.

import { useMemo, useState } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { DashCard } from "../../dashboard/DashCard";
import { NextActionDialog } from "../../review-screens/project/NextActionDialog";
import { ProjectReviewMenu } from "../../review-screens/project/ProjectReviewMenu";
import { Standing } from "../hub/page/StandingForm";
import { useSummaries } from "../hub/use-summaries";
import { refOfNote } from "../../review-screens/project/refs";
import { titleOf } from "../../workspace/names";
import { howFrom, useWorkspace } from "../../workspace/store";
import { treeOf } from "../../workspace/tree";
import { ProjectStateMenu } from "../state/StateChips";

export function Status({ project }: { project: NoteMeta }) {
  const ref = useMemo(() => refOfNote(project), [project]);
  const [choosing, setChoosing] = useState(false);
  const { list } = useSummaries();
  const standing = list?.find((s) => s.path === project.path)?.standing ?? null;
  const next = useWorkspace((s) => (ref.nextActionId ? treeOf(s.notes).byId.get(ref.nextActionId) : undefined));
  return (
    <DashCard title="Status" icon="circle-dot">
      <dl className="kasten-projpanel-facts">
        <dt>State</dt>
        <dd>
          <ProjectStateMenu project={project} />
        </dd>
        <dt>Next</dt>
        <dd>
          {next ? (
            <>
              <button type="button" className="kasten-projpanel-next" title={titleOf(next)} onClick={(event) => useWorkspace.getState().openPath(next.path, howFrom(event))}>
                {titleOf(next)}
              </button>
              <IconButton icon="edit" size="sm" label="Change the next action" onClick={() => setChoosing(true)} />
            </>
          ) : (
            <button type="button" className="kasten-projpanel-next is-empty" onClick={() => setChoosing(true)}>
              Choose the next action
            </button>
          )}
        </dd>
        <dt>Review</dt>
        <dd>
          <ProjectReviewMenu project={project} />
        </dd>
      </dl>
      <Standing project={project} standing={standing} />
      {choosing && <NextActionDialog project={ref} onClose={() => setChoosing(false)} />}
    </DashCard>
  );
}
