// More lists for the design page: to-dos, long facts, long lists with a
// window, and a listbox that a field drives.

import { memo, useCallback, useMemo, useState, type ReactNode } from "react";

import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { PickAction, PickBar } from "../../ui/PickBar";
import { Row } from "../../ui/Row";
import { RowGroup } from "../../ui/RowGroup";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { SearchField } from "../../ui/SearchField";
import { StatusButton } from "../../ui/StatusMark";
import { useListField, useListKeys, useListState, type ListGroup, type ListKeys } from "../../ui/useListKeys";

const none = () => {};
const itself = (id: string) => id;

const Line = memo(function Line({ id }: { id: string }) {
  return <Row id={id} title={id} mark={<Icon name="page" className="size-4" />} facts={<span>today</span>} />;
});

const PACKING = ["Passport", "Camera and the long lens", "Something to read"];

export function ToDos() {
  const [done, setDone] = useState<ReadonlySet<string>>(new Set(["Camera and the long lens"]));
  const [beside, setBeside] = useState<string | null>(null);
  const tick = useCallback((ids: string[]) => setDone((was) => new Set([...PACKING].filter((id) => was.has(id) !== ids.includes(id)))), []);
  const keys = useListKeys({ rows: PACKING, pickable: true, onTick: tick, onPeek: setBeside, textOf: itself });
  return (
    <div className="design-frame" style={{ width: 420 }}>
      <RowList label="To-dos" keys={keys}>
        {PACKING.map((id) => (
          <Row
            key={id}
            id={id}
            title={id}
            done={done.has(id)}
            mark={<StatusButton status={done.has(id) ? "done" : "todo"} does="Tick" onPress={() => tick([id])} />}
            facts={beside === id ? "open beside" : undefined}
          />
        ))}
      </RowList>
    </div>
  );
}

const project = (name: string) => (
  <span key="project">
    <Icon name="folder" className="size-3.5" />
    {name}
  </span>
);
const LONG: [string, ReactNode[]][] = [
  ["Draft the evaluation section of the paper", [project("Photo workshop and duplicate measurements"), "28 Nov"]],
  ["Ask three people", ["#people", project("Photo workshop"), "1 Dec"]],
  ["Only a long fact, and it stands last", [project("Photo workshop and duplicate measurements")]],
];
const LONG_IDS = LONG.map(([title]) => title);

function Facts({ width }: { width: number }) {
  const keys = useListKeys({ rows: LONG_IDS, pickable: true });
  return (
    <div className="design-frame" style={{ width, resize: "horizontal" }}>
      <RowList label={`Long facts at ${width}`} keys={keys}>
        {LONG.map(([title, facts]) => (
          <Row key={title} id={title} title={title} mark={<Icon name="page" className="size-4" />} facts={facts} actions={<IconButton icon="more" size="sm" label={`More for ${title}`} title="More" />} />
        ))}
      </RowList>
    </div>
  );
}

export function LongFacts() {
  return (
    <div className="design-row" style={{ alignItems: "flex-start" }}>
      <Facts width={300} />
      <Facts width={420} />
      <Facts width={620} />
    </div>
  );
}

const MANY = Array.from({ length: 5000 }, (_, i) => `Line ${(i + 1).toLocaleString()}`);

function ManyBar({ keys }: { keys: ListKeys }) {
  const count = useListState(keys, (s) => s.picked.size);
  return (
    <PickBar label="Picked lines" place="over" count={count} total={MANY.length} onPickAll={keys.pickAll} onClear={keys.clear}>
      <PickAction label="Trash" keys="Del" icon="trash" danger onPress={none} />
    </PickBar>
  );
}

export function Many() {
  const [ahead, setAhead] = useState<string[]>([]);
  const prefetch = useCallback((id: string) => setAhead((was) => [...was, id]), []);
  const keys = useListKeys({ rows: MANY, pickable: true, textOf: itself, prefetch });
  return (
    <>
      <p className="design-value" id="design-ahead">
        Fetched ahead: {ahead.slice(-4).join(", ") || "nothing"}
      </p>
      <div style={{ position: "relative" }}>
        <div className="design-frame" style={{ height: 238 }}>
          <RowList label="5,000 lines" keys={keys} room>
            <RowWindow ids={MANY}>{(id) => <Line id={id} />}</RowWindow>
          </RowList>
        </div>
        <ManyBar keys={keys} />
      </div>
    </>
  );
}

const A = Array.from({ length: 120 }, (_, i) => `Early ${i + 1}`);
const B = Array.from({ length: 500 }, (_, i) => `Late ${i + 1}`);

export function TwoWindows() {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [beside, setBeside] = useState<string | null>(null);
  const rows = useMemo<ListGroup[]>(() => [{ id: "early", items: A, folded: folded.has("early") }, { id: "late", items: B, folded: folded.has("late") }], [folded]);
  const keys = useListKeys({
    rows,
    pickable: true,
    peek: beside,
    // As a view does that reads the page before it shows it.
    onPeek: (id) => void setTimeout(() => setBeside(id), 90),
    onFold: (id, shut) => setFolded((was) => new Set(shut ? [...was, id] : [...was].filter((g) => g !== id))),
    textOf: itself,
  });
  return (
    <>
      <p className="design-value" id="design-beside">
        Beside: {beside ?? "nothing"}
      </p>
      <div className="design-frame" style={{ height: 238, resize: "vertical" }}>
        <RowList label="Two groups" keys={keys}>
          {rows.map((group) => (
            <RowGroup key={group.id} id={group.id} name={group.id === "early" ? "Early" : "Late"}>
              <RowWindow ids={group.items}>{(id) => <Line id={id} />}</RowWindow>
            </RowGroup>
          ))}
        </RowList>
      </div>
    </>
  );
}

const ANIMALS = ["Ant", "Badger", "Bee", "Cat", "Crane", "Dormouse"];

export function Picker() {
  const [find, setFind] = useState("");
  const [chosen, setChosen] = useState("nothing");
  const rows = useMemo(() => ANIMALS.filter((name) => name.toLowerCase().includes(find.toLowerCase())), [find]);
  const keys = useListKeys({ rows, onOpen: setChosen });
  const field = useListField(keys);
  return (
    <div className="design-frame" style={{ width: 228, padding: 6 }}>
      <SearchField value={find} onChange={setFind} placeholder="Find an animal" input={field} />
      <RowList label="Animals" keys={keys} as="listbox" size="nav" still>
        {rows.map((id) => (
          <Row key={id} id={id} title={id} />
        ))}
      </RowList>
      <p className="design-value">Chosen: {chosen}</p>
    </div>
  );
}
