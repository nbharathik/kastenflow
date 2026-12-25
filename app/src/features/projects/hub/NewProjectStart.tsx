// A quiet line in the page of a project with nothing in it yet: what it could
// start from. Writing in the page, or making anything in the project, takes the
// line away; a setup chosen here is one change that Undo takes back. All of
// them, with what each would make, are behind "More setups…".

import "./new-project.css";

import { lazy, Suspense, useEffect, useState } from "react";

import type { SetupInfo } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { focusPageSoon } from "../../../shell/sidebar/focus-page";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { addSetup } from "./create-project";

const SetupDialog = lazy(() => import("./SetupDialog").then((m) => ({ default: m.SetupDialog })));

/** Saved setups named in the line; the rest are in the dialog. */
const MOST_SAVED = 3;

export function NewProjectStart({ project }: { project: Pick<NoteMeta, "path" | "title" | "project" | "kind"> }) {
  const folder = project.project;
  const client = useWorkspace((s) => s.client);
  const bare = useWorkspace((s) => {
    const page = noteAt(s.notes, project.path);
    return folder !== null && page !== undefined && page.words === 0 && !page.locked && !s.notes.some((n) => n.project === folder && n.path !== project.path);
  });
  const [blank, setBlank] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [setups, setSetups] = useState<SetupInfo[]>([]);
  const wanted = bare && !blank;

  useEffect(() => {
    // The dialog can rename and delete them: read again once it closes.
    if (!wanted || more || !client) return;
    let live = true;
    client.listSetups().then(
      (list) => live && setSetups(list),
      () => {
        // Without setups there is nothing to offer, and the page is as good without the line.
      },
    );
    return () => {
      live = false;
    };
  }, [client, wanted, more]);

  if (folder === null) return null;
  const home = { folder, title: titleOf(project) };
  const add = async (setup: SetupInfo) => {
    setBusy(true);
    await addSetup(home, setup);
    setBusy(false);
  };
  const own = setups.filter((s) => s.saved);
  const choice = (setup: SetupInfo) => (
    <button key={setup.id} type="button" className="kasten-start-choice" title={setup.summary} disabled={busy} onClick={() => void add(setup)}>
      <span aria-hidden="true">{setup.icon}</span>
      {setup.name}
    </button>
  );
  return (
    <>
      {wanted && setups.length > 0 && (
        <div role="group" aria-label="Start from" className="kasten-start">
          <span className="kasten-start-word">Start from</span>
          <button
            type="button"
            className="kasten-start-choice"
            title="Leave the page empty"
            disabled={busy}
            onClick={() => {
              setBlank(true);
              focusPageSoon(project.title);
            }}
          >
            Blank
          </button>
          {setups.filter((s) => !s.saved).map(choice)}
          {own.length > 0 && <span className="kasten-start-word">Your setups</span>}
          {own.slice(0, MOST_SAVED).map(choice)}
          <button type="button" className="kasten-start-choice" title="See what each one makes" disabled={busy} onClick={() => setMore(true)}>
            More setups…
          </button>
        </div>
      )}
      {more && (
        <Suspense fallback={null}>
          <SetupDialog project={home} onClose={() => setMore(false)} />
        </Suspense>
      )}
    </>
  );
}
