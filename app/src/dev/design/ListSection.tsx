// The list parts (Row, RowGroup, StatusMark, useListKeys, PickBar) in use and
// in each state. Try it with the keyboard alone: Tab into a list, then the
// arrows, X, Space, Enter, C and the rest.

import { memo, useCallback, useMemo, useState } from "react";

import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { PickAction, PickBar } from "../../ui/PickBar";
import { Row } from "../../ui/Row";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { SearchField } from "../../ui/SearchField";
import { STATUSES, STATUS_NAMES, StatusButton, StatusMark, type Status } from "../../ui/StatusMark";
import { useListKeys, useListState, type ListGroup, type ListKeys } from "../../ui/useListKeys";
import { Section } from "./Section";

interface Task {
  id: string;
  title: string;
  status: Status;
  tag?: string;
  date?: string;
}

const START: Task[] = [
  { id: "t1", title: "Draft the evaluation section", status: "doing", tag: "writing", date: "Fri" },
  { id: "t2", title: "Choose the best of a burst", status: "doing", tag: "core", date: "28 Nov" },
  { id: "t3", title: "Ask three people to try it", status: "todo", tag: "people", date: "1 Dec" },
  { id: "t4", title: "Show 300 matches without tiring anybody", status: "todo", tag: "design", date: "4 Dec" },
  { id: "t5", title: "Book the room for the demo", status: "todo", tag: "people" },
  { id: "t6", title: "A very long title that keeps going and going, so that it has to give way at some point, as long titles do when the window is narrow and there is no more room", status: "todo", tag: "core", date: "9 Dec" },
  { id: "t7", title: "Pick a name", status: "done", date: "14 Oct" },
  { id: "t8", title: "Find duplicates in 40,000 photos", status: "done", date: "9 Oct" },
  { id: "t9", title: "Sort by the camera's own clock", status: "dropped", date: "2 Oct" },
];
const GROUPS: Status[] = ["doing", "todo", "done", "dropped"];
const none = () => {};

const TaskRow = memo(function TaskRow({ task, onStatus }: { task: Task; onStatus: (id: string) => void }) {
  return (
    <Row
      id={task.id}
      title={task.title}
      done={task.status === "done" || task.status === "dropped"}
      mark={<StatusButton status={task.status} does="Change the status" onPress={() => onStatus(task.id)} />}
      facts={[task.tag && <span key="tag">#{task.tag}</span>, task.date && <time key="date">{task.date}</time>]}
      actions={<IconButton icon="more" size="sm" label={`More for ${task.title}`} title="More" onClick={none} />}
    />
  );
});

function TaskBar({ keys, onStatus, onTrash }: { keys: ListKeys; onStatus: (ids: string[]) => void; onTrash: (ids: string[]) => void }) {
  const count = useListState(keys, (s) => s.picked.size);
  return (
    <PickBar label="Picked tasks" count={count} onAll={none} onClear={keys.clear}>
      <PickAction label="Status" keys="S" onPress={() => onStatus(keys.subjects())} />
      <PickAction label="Date" keys="D" onPress={none} />
      <PickAction label="Move" keys="M" onPress={none} />
      <PickAction label="Trash" keys="Del" danger onPress={() => onTrash(keys.subjects())} />
    </PickBar>
  );
}

function Tasks() {
  const [tasks, setTasks] = useState(START);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set(["dropped"]));
  const [find, setFind] = useState("");
  const [beside, setBeside] = useState<string | null>(null);
  const [said, setSaid] = useState("Nothing opened yet");
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const rows = useMemo<ListGroup[]>(
    () => GROUPS.map((g) => ({ id: g, folded: folded.has(g), items: tasks.filter((t) => t.status === g && t.title.toLowerCase().includes(find.toLowerCase())).map((t) => t.id) })),
    [tasks, folded, find],
  );
  const step = useCallback((ids: string[]) => setTasks((all) => all.map((t) => (ids.includes(t.id) ? { ...t, status: GROUPS[(GROUPS.indexOf(t.status) + 1) % GROUPS.length]! } : t))), []);
  const one = useCallback((id: string) => step([id]), [step]);
  const trash = useCallback((ids: string[]) => setTasks((all) => all.filter((t) => !ids.includes(t.id))), []);
  const add = useCallback((near: string | null) => {
    const status = (near && (GROUPS.includes(near as Status) ? (near as Status) : START.find((t) => t.id === near)?.status)) || "todo";
    const id = `n${performance.now()}`;
    setTasks((all) => [{ id, title: "A new task", status }, ...all]);
  }, []);
  const keys = useListKeys({
    rows,
    pickable: true,
    onOpen: (id) => setSaid(`Opened ${byId.get(id)?.title}`),
    onPeek: setBeside,
    onNew: add,
    onFilter: () => document.querySelector<HTMLInputElement>("#design-find input")?.focus(),
    onFold: (id, shut) => setFolded((was) => new Set(shut ? [...was, id] : [...was].filter((g) => g !== id))),
    actions: { status: step, trash },
    textOf: (id) => byId.get(id)?.title ?? "",
    onMenu: (id, at) => setSaid(`Menu for ${byId.get(id)?.title} at ${Math.round(at.x)}, ${Math.round(at.y)}`),
  });
  return (
    <>
      <div className="design-row" id="design-find">
        <div onKeyDown={(event) => keys.onFieldKey(event)}>
          <SearchField value={find} onChange={setFind} placeholder="Filter the tasks" />
        </div>
        <span className="design-value" aria-live="polite">
          {said}. Beside: {beside ? byId.get(beside)?.title : "nothing"}
        </span>
      </div>
      <div className="design-frame" style={{ height: 420, resize: "horizontal" }}>
        <RowList label="Tasks" keys={keys} still={find !== ""}>
          {rows.map((group) => (
            <RowGroup key={group.id} id={group.id} name={STATUS_NAMES[group.id as Status]} mark={<StatusMark status={group.id as Status} label="" />} onNew={add} newLabel="New task">
              {group.items.map((id) => (
                <TaskRow key={id} task={byId.get(id)!} onStatus={one} />
              ))}
            </RowGroup>
          ))}
        </RowList>
        <TaskBar keys={keys} onStatus={step} onTrash={trash} />
      </div>
    </>
  );
}

const MANY = Array.from({ length: 5000 }, (_, i) => `Line ${(i + 1).toLocaleString()}`);
const Line = memo(function Line({ id }: { id: string }) {
  return <Row id={id} title={id} mark={<Icon name="page" className="size-4" />} facts={<span>today</span>} />;
});

function Many() {
  const keys = useListKeys({ rows: MANY, pickable: true, textOf: (id) => id });
  return (
    <div className="design-frame" style={{ height: 204 }}>
      <RowList label="5,000 lines" keys={keys}>
        <RowWindow ids={MANY}>{(id) => <Line id={id} />}</RowWindow>
      </RowList>
    </div>
  );
}

const PAGES = ["Roadmap", "Duplicate score", "Talk: tool use", "Seaside trip"];

function Small() {
  const keys = useListKeys({ rows: PAGES, peek: "Duplicate score", textOf: (id) => id });
  return (
    <div style={{ width: 228 }}>
      <RowList label="Pages" keys={keys} size="nav">
        {PAGES.map((id) => (
          <Row key={id} id={id} title={id} mark={<Icon name="page" className="size-4" />} actions={<IconButton icon="more" size="sm" label={`More for ${id}`} title="More" />} />
        ))}
      </RowList>
    </div>
  );
}

/** Each state held still, so it can be looked at without a pointer or a key. */
function States() {
  const rows = ["At rest", "Current", "Picked", "Open beside", "Finished"];
  const keys = useListKeys({ rows, pickable: true, picked: ["Picked"], peek: "Open beside" });
  return (
    <div className="design-frame design-held">
      <RowList label="Row states" keys={keys}>
        {rows.map((id) => (
          <Row
            key={id}
            id={id}
            title={id}
            className={id === "Current" ? "design-current" : ""}
            done={id === "Finished"}
            mark={<StatusMark status={id === "Finished" ? "done" : "todo"} />}
            facts={[<span key="a">core</span>, <time key="b">28 Nov</time>]}
            actions={<IconButton icon="more" size="sm" label={`More for ${id}`} title="More" />}
          />
        ))}
      </RowList>
    </div>
  );
}

export function ListSection() {
  const [status, setStatus] = useState<Status>("todo");
  return (
    <Section id="lists" title="Lists" note="Row, RowGroup, StatusMark, PickBar and useListKeys. Tab into a list, then use the keys: arrows or J K, Enter, Space, X, Shift with the arrows, Ctrl+A, Esc, C, /, S and Del.">
      <h3>StatusMark: every state at 14 and 16 px, and one that changes as it is pressed</h3>
      <div className="design-row" style={{ gap: 16 }}>
        {([14, 16] as const).map((size) => STATUSES.map((s) => <StatusMark key={`${s}${size}`} status={s} size={size} />))}
        <StatusButton status={status} size={16} does="Next state" onPress={() => setStatus(STATUSES[(STATUSES.indexOf(status) + 1) % STATUSES.length]!)} />
        <span>{STATUS_NAMES[status]}</span>
      </div>
      <h3>Row: each state</h3>
      <States />
      <h3>A grouped list with everything on. Drag its corner to make it narrow.</h3>
      <Tasks />
      <h3>5,000 rows in a window</h3>
      <Many />
      <h3>28 px, for a sidebar</h3>
      <Small />
      <h3>Rows on their own, and with a second line</h3>
      <div className="design-frame" style={{ width: 372 }}>
        <Row id="one" title="Burst photos need a rule for closed eyes" detail="Maybe the score should drop when nobody looks up." facts={<time>09:12</time>} onOpen={none} active />
        <Row id="two" title="Harbour restaurant, from Mira" detail="The one with the blue door, book ahead." facts={<time>Yesterday</time>} onOpen={none} />
        <Row id="three" title="One line on its own" facts={<time>Tuesday</time>} onOpen={none} actions={<IconButton icon="trash" size="sm" label="Trash" />} />
      </div>
    </Section>
  );
}
