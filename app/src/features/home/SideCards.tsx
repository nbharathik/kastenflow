// The slim column beside Home's list: the first open to-dos, with a field to
// add one, and what waits in the Inbox. Each is one calm block with a title
// row; "Tasks" and "Triage" go to the whole thing.

import { useMemo } from "react";

import { useToday } from "../../lib/use-today";
import type { TaskRow } from "../../lib/vault/types";
import { DashCard } from "../dashboard/DashCard";
import { SeeAll } from "../dashboard/Minis";
import { NoteRow } from "../dashboard/NoteRow";
import { TodoList } from "../dashboard/TodoList";
import { queueOf } from "../inbox/queue";
import { useWorkspace } from "../workspace/store";
import { roveKeys } from "./roving";
import { ago } from "./when";

/** To-dos shown before "N more". */
const TODOS = 5;
/** Quick notes shown before "Triage". */
const CARDS = 3;

const notTemplates = (row: TaskRow) => !row.path.startsWith("templates/");
const goTasks = () => useWorkspace.getState().go({ view: "tasks" });

/** `withToday`: the Today card lists what is due today, so this one leaves it out; `withDates`: so do the next dates with
 * what comes after. */
export function Todos({ withToday = false, withDates = false }: { withToday?: boolean; withDates?: boolean }) {
  const find = useMemo(() => ({ key: "home:journal", find: () => useWorkspace.getState().ensureJournal() }), []);
  const today = useToday();
  const filter = useMemo(() => (row: TaskRow) => notTemplates(row) && !(withToday && row.due === today) && !(withDates && row.due !== null && row.due > today), [withToday, withDates, today]);
  return (
    <DashCard title="To-dos" icon="tasks" actions={<SeeAll label="Tasks" run={goTasks} />}>
      <div onKeyDown={roveKeys}>
        <TodoList filter={filter} addTo={find} limit={TODOS} where="project" onMore={goTasks} empty="Nothing to do. A new to-do goes into today's journal." />
      </div>
    </DashCard>
  );
}

/** What waits for triage: the Inbox and the captures nobody has filed, less those put off to a later day. */
export function Inbox() {
  const notes = useWorkspace((s) => s.notes);
  const today = useToday();
  const cards = useMemo(() => queueOf(notes, today), [notes, today]);
  if (cards.length === 0) return null;
  return (
    <DashCard title="Inbox" icon="inbox" count={cards.length} actions={<SeeAll label="Triage" run={() => useWorkspace.getState().go({ view: "inbox", path: "triage" })} />}>
      <div className="kasten-dash-rows" onKeyDown={roveKeys}>
        {cards.slice(0, CARDS).map((card) => (
          <NoteRow key={card.path} note={card} detail={ago(card.modified)} />
        ))}
      </div>
    </DashCard>
  );
}
