import { type JSX, useEffect, useState } from "react";

import { type BrandKit, markOf } from "../../brand/brand.ts";
import { followedMark } from "../../brand/following.ts";
import { follow, projectKit, shareLook, takeProjectLook } from "../../brand/project-look.ts";
import type { EditorSession } from "../../session/session.ts";
import { TextButton } from "../../ui/Button.tsx";
import { useEditorValue } from "../../useEditor.ts";

/**
 * The look the decks of a project share: chosen from one of its decks, given to its new decks, and offered to those that follow it when it
 * changes. Only in a deck of a project.
 */
export function ProjectLook({ session }: { session: EditorSession }): JSX.Element | null {
  const project = session.host.brand?.project;
  const mark = useEditorValue(session, (state) => followedMark(state.deck.theme));
  const [kit, setKit] = useState<BrandKit | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    projectKit(session).then(
      (found) => live && setKit(found),
      () => live && setProblem("The project's look could not be read."),
    );
    return () => {
      live = false;
    };
  }, [session]);
  if (!project) return null;

  const share = () => {
    setProblem(null);
    shareLook(session).then(
      (saved) => {
        setKit(saved);
        session.host.notify?.(`New decks in “${project}” start with this look.`);
      },
      (error: unknown) => setProblem(error instanceof Error ? error.message : "The look could not be kept."),
    );
  };
  const same = kit != null && mark === markOf(kit);
  const words = kit == null ? `“${project}” has no look of its own yet.` : same ? `This deck follows the look of “${project}”.` : mark !== null ? `“${project}” has a new look.` : `“${project}” has a look for its decks.`;
  return (
    <div className="ks-th-project">
      <h4 className="ks-th-group">Project</h4>
      <p className="ks-sp-hint" role="status">
        {problem ?? (kit === undefined ? "" : words)}
      </p>
      {kit === undefined ? null : (
        <div className="ks-sp-actions">
          {kit && !same ? <TextButton onClick={() => takeProjectLook(session, kit)}>Use the project's look</TextButton> : null}
          <TextButton onClick={share}>{kit ? "Give the project this deck's look" : "Use this look for the project"}</TextButton>
          {mark !== null ? <TextButton onClick={() => follow(session, null)}>Stop following</TextButton> : null}
        </div>
      )}
    </div>
  );
}
