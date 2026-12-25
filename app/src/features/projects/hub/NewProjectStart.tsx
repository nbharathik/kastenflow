// The one quiet line on a project's empty page: write below, which needs no
// choice, or start from something. The setups, the layouts and the project's
// home are all behind that one word. Writing takes the line away; what is
// chosen here is one change that Undo takes back.

import "./new-project.css";

import { lazy, Suspense, useEffect, useState } from "react";

import type { SetupInfo } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { Menu } from "../../../shell/Menu";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon } from "../../../ui/Icon";
import { projectHome } from "../home";
import { foldHome, useBareProject, useHomeFolded } from "../home-fold";
import { applyLayout } from "../layouts/apply";
import { LAYOUTS } from "../layouts/layouts";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { addSetup } from "./create-project";

const SetupDialog = lazy(() => import("./SetupDialog").then((m) => ({ default: m.SetupDialog })));

/** Saved setups named in the menu; the rest are in the dialog. */
const MOST_SAVED = 3;

export function NewProjectStart({ project }: { project: NoteMeta }) {
  const folder = project.project;
  const client = useWorkspace((s) => s.client);
  const bare = useBareProject(project);
  const folded = useHomeFolded(folder ?? "");
  const [more, setMore] = useState(false);
  const [setups, setSetups] = useState<SetupInfo[]>([]);

  useEffect(() => {
    // The dialog can rename and delete them: read again once it closes.
    if (!bare || more || !client) return;
    let live = true;
    client.listSetups().then(
      (list) => live && setSetups(list),
      () => {
        // Without setups there are still the layouts.
      },
    );
    return () => {
      live = false;
    };
  }, [client, bare, more]);

  if (!folder || project.locked) return null;
  const home = { folder, title: titleOf(project) };
  const setupItem = (setup: SetupInfo): MenuEntry => ({
    label: setup.name,
    icon: <span aria-hidden="true">{setup.icon}</span>,
    onSelect: () => void addSetup(home, setup),
  });
  const own = setups.filter((s) => s.saved);
  // A project with pages in it is past its setup, and one without any has none to link.
  const layouts = LAYOUTS.filter((l) => !bare || l.id !== "sub-pages");
  const items: MenuEntry[] = [
    ...(bare && setups.length > 0
      ? [
          { heading: "Pages to begin with" },
          ...setups.filter((s) => !s.saved).map(setupItem),
          ...own.slice(0, MOST_SAVED).map(setupItem),
          { label: "See what each one makes…", icon: <Icon name="eye" className="size-4" />, onSelect: () => setMore(true) },
        ]
      : []),
    { heading: "Layout of this page" },
    ...layouts.map((l): MenuEntry => ({ label: l.name, icon: <Icon name="layout" className="size-4" />, onSelect: () => void applyLayout(project, l.id) })),
    ...(folded && projectHome(project.props).shown
      ? (["divider", { label: "Show the project home", icon: <Icon name="dashboard" className="size-4" />, onSelect: () => foldHome(folder, false) }] satisfies MenuEntry[])
      : []),
  ];
  return (
    <>
      <div role="group" aria-label="Start from" className="kasten-start">
        <span>Write below, or </span>
        <Menu label="Start from…" align="left" items={items} buttonClass="kasten-start-choice">
          start from…
        </Menu>
      </div>
      {more && (
        <Suspense fallback={null}>
          <SetupDialog project={home} onClose={() => setMore(false)} />
        </Suspense>
      )}
    </>
  );
}
