// One project as it was on an earlier day: pick the day, read what would
// change, then do it as one change that Undo takes back. The rest of the vault
// stays as it is, and a page that moved to another place since stays there.

import { useEffect, useMemo, useState } from "react";

import { addDays, dateOf, dayFrom, longDay } from "../../../lib/dates";
import type { ProjectBack } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Modal } from "../../../ui/Modal";
import { titleOf } from "../../workspace/names";
import { writeEverythingOrStop } from "../../workspace/page/before-exit";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { undoCommitted } from "../../workspace/undo";
import { useBackRequest } from "./request";

/** Files named before "and … more". */
const SHOWN = 8;

/** The last moment of a day here. */
const endOf = (day: string) => dateOf(addDays(day, 1)).getTime() - 1;

const problemOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What a file is called without its project's folder. */
const nameIn = (project: string, path: string) => path.replace(`projects/${project}/`, "").replace(/\.md$/, "");

function Files({ project, title, paths }: { project: string; title: string; paths: string[] }) {
  if (paths.length === 0) return null;
  const more = paths.length - SHOWN;
  return (
    <section className="mt-3">
      <h3 className="text-13 font-medium">
        {title} ({paths.length})
      </h3>
      <ul className="mt-1 text-13 text-(--kt-muted)">
        {paths.slice(0, SHOWN).map((path) => (
          <li key={path} className="truncate" title={path}>
            {nameIn(project, path)}
          </li>
        ))}
        {more > 0 && <li>and {more} more</li>}
      </ul>
    </section>
  );
}

type Look = { day: string; back?: ProjectBack; problem?: string };

export default function ProjectBackDialog() {
  const project = useBackRequest((s) => s.project)!;
  const close = useBackRequest((s) => s.close);
  const notes = useWorkspace((s) => s.notes);
  const title = useMemo(() => {
    const page = notes.find((n) => n.kind === "project" && n.project === project);
    return page ? titleOf(page) : project;
  }, [notes, project]);
  const [day, setDay] = useState(() => dayFrom(-1));
  const [look, setLook] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let left = false;
    const { client } = useWorkspace.getState();
    if (!client) return;
    writeEverythingOrStop()
      .then(() => client.projectBack(project, endOf(day)))
      .then((back) => !left && setLook({ day, back }))
      .catch((err: unknown) => !left && setLook({ day, problem: problemOf(err) }));
    return () => {
      left = true;
    };
  }, [project, day]);

  const seen = look?.day === day ? look : null;
  const back = seen?.back;
  const same = back && back.changed.length + back.returning.length + back.away.length === 0;

  const restore = async () => {
    const { client, toast } = useWorkspace.getState();
    if (!client || !back) return;
    setBusy(true);
    try {
      const done = await client.restoreProjectTo(project, endOf(day));
      await reloadLists();
      toast(`“${title}” is as it was on ${longDay(day)}`, undoCommitted(done.commit, { said: `“${title}” is as it was before you took it back` }));
      close();
    } catch (err) {
      setLook({ day, problem: problemOf(err) });
      setBusy(false);
    }
  };

  return (
    <Modal label={`Take “${title}” back to a day`} onClose={close} className="ui-dialog w-[min(100%,480px)]">
      <h2 className="ui-dialog-title">Take “{title}” back to a day</h2>
      <div className="ui-dialog-body">
        <p>The project becomes what it was at the end of that day. Everything else in the vault stays as it is now.</p>
        <div className="mt-3">
          <DateField label="Day" value={day} past clearable={false} autoFocus disabled={busy} onChange={(next) => next && setDay(next)} />
        </div>
        <div aria-live="polite" className="max-h-72 overflow-y-auto">
          {!seen && <p className="mt-3 text-13 text-(--kt-muted)">Looking at what would change…</p>}
          {seen?.problem && (
            <p role="alert" className="mt-3 text-13 text-(--kr-bad-ink)">
              {seen.problem}
            </p>
          )}
          {same && <p className="mt-3">Nothing to take back: the project is as it was then.</p>}
          {back && (
            <>
              <Files project={project} title="Get the text they had" paths={back.changed} />
              <Files project={project} title="Come back" paths={back.returning} />
              <Files project={project} title="Made since, go to the trash" paths={back.away} />
              <Files project={project} title="Moved since, stay where they are" paths={back.staying} />
            </>
          )}
        </div>
        {back && !same && <p className="mt-3">It is one change: Undo takes it all back.</p>}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={close}>Cancel</Button>
        <Button tone="primary" disabled={busy || !back || same} onClick={() => void restore()}>
          {busy ? "Taking it back…" : "Take it back"}
        </Button>
      </footer>
    </Modal>
  );
}
