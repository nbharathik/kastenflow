// The bars (PaneBar, PickBar's small and full forms), keycaps, waits and
// empty places, each in the states a view can put them in.

import { useState } from "react";

import { Button } from "../../ui/Button";
import { FilterButton, FilterChips, type FilterDef } from "../../ui/FilterChips";
import { Icon } from "../../ui/Icon";
import { Kbd } from "../../ui/Kbd";
import { PaneBar, type PaneAction, type PaneCrumb } from "../../ui/PaneBar";
import { PickAction, PickBar, PickDivider } from "../../ui/PickBar";
import { Segmented } from "../../ui/Segmented";
import { EmptyState } from "../../ui/States";
import { Loading } from "../../ui/Wait";
import { Section } from "./Section";

const none = () => {};
const CRUMBS: PaneCrumb[] = [
  { id: "home", label: "Photo workshop", icon: "📷", onOpen: none },
  { id: "notes", label: "Notes and measurements", onOpen: none },
  { id: "tests", label: "Tests with 40,000 photos", onOpen: none },
  { id: "page", label: "Duplicate score" },
];
const ACTIONS: PaneAction[] = [
  { id: "new", label: "New", icon: "plus", keys: "C", text: true, onSelect: none },
  { id: "filter", label: "Filter", icon: "filter", keys: "/", onSelect: none },
  { id: "display", label: "Display", icon: "sliders", active: true, onSelect: none },
];
const LONG_NAME: PaneCrumb[] = [
  { id: "home", label: "Work", onOpen: none },
  { id: "page", label: "What we learned from testing the duplicate finder on 40,000 photos of holidays" },
];
/** One that is off stays off in "more". */
const OFF: PaneAction[] = [...ACTIONS, { id: "empty", label: "Empty the trash", icon: "trash", disabled: true, onSelect: () => console.error("An action that is off was run") }];
const WIDTHS = [1000, 620, 460, 340];

function Pane({ width, crumbs = CRUMBS, actions = ACTIONS }: { width: number; crumbs?: PaneCrumb[]; actions?: PaneAction[] }) {
  const [view, setView] = useState("list");
  const [panel, setPanel] = useState(false);
  return (
    <div className="design-frame" style={{ width, resize: "horizontal", overflow: "hidden" }}>
      <PaneBar
        back={{ can: true, onPress: none, keys: "Alt+Left" }}
        forward={{ can: false, onPress: none, keys: "Alt+Right" }}
        crumbs={crumbs}
        middle={
          <Segmented
            label="View"
            iconsOnly
            value={view}
            onChange={setView}
            choices={[
              { value: "list", label: "List", icon: "page" },
              { value: "board", label: "Board", icon: "board" },
            ]}
          />
        }
        aside={width > 600 ? <span className="ui-panebar-text">Not saved</span> : undefined}
        actions={actions}
        panel={{ open: panel, onToggle: () => setPanel(!panel) }}
        more={[{ label: "Copy link", icon: <Icon name="link" className="size-4" />, onSelect: none }]}
      />
    </div>
  );
}

function Waiting() {
  const [waiting, setWaiting] = useState(false);
  const wait = (ms: number) => {
    setWaiting(true);
    setTimeout(() => setWaiting(false), ms);
  };
  return (
    <>
      <div className="design-row">
        <Button onClick={() => wait(120)}>Quick read (120 ms)</Button>
        <Button onClick={() => wait(230)}>Just late (230 ms)</Button>
        <Button onClick={() => wait(1500)}>Slow read (1.5 s)</Button>
      </div>
      <div className="design-frame" style={{ width: 372, height: 160 }}>
        <Loading when={waiting} label="Opening the list" shape="list">
          <p style={{ padding: 16 }}>The list is here.</p>
        </Loading>
      </div>
    </>
  );
}

const TAGS = Array.from({ length: 40 }, (_, i) => ({ value: `t${i}`, label: `#tag ${i + 1}`, detail: String(40 - i) }));

function Filters() {
  const [on, setOn] = useState<Record<string, string | null>>({ status: "Active", tag: "#tag 3" });
  const def = (id: string, label: string, icon: FilterDef["icon"], options: FilterDef["options"]): FilterDef => ({
    id,
    label,
    icon,
    options,
    value: on[id] ?? null,
    onPick: (value) => setOn({ ...on, [id]: options.find((o) => o.value === value)!.label }),
    onClear: () => setOn({ ...on, [id]: null }),
  });
  const filters = [
    def("status", "Status", "circle-dot", ["Active", "Paused", "Done"].map((label) => ({ value: label, label }))),
    def("tag", "Tag", "tag", TAGS),
    def("archived", "Archived", "archive", [{ value: "on", label: "Archived" }]),
  ];
  return (
    <div className="design-row">
      <FilterButton filters={filters} />
      <FilterChips filters={filters} onClearAll={() => setOn({})} />
    </div>
  );
}

export function BarsSection() {
  const [count, setCount] = useState(3);
  return (
    <Section id="bars" title="Bars, waits and empty places" note="PaneBar at several widths (drag a corner): the path shortens from its middle and actions fold into More. PickBar in its full and small forms.">
      <h3>PaneBar</h3>
      {WIDTHS.map((width) => (
        <Pane key={width} width={width} />
      ))}
      <Pane width={1000} crumbs={LONG_NAME} />
      <Pane width={340} crumbs={LONG_NAME} actions={OFF} />
      <h3>FilterButton and FilterChips: a few choices, a long list, a switch</h3>
      <Filters />
      <h3>PickBar: many actions, busy, and small for a sidebar</h3>
      <div className="design-row">
        <Button onClick={() => setCount(count > 0 ? 0 : 3)}>{count > 0 ? "Let go" : "Pick three"}</Button>
      </div>
      <PickBar label="Picked rows" count={count} total={40} onPickAll={() => setCount(40)} onClear={() => setCount(0)} onAll={none}>
        <PickDivider />
        <PickAction icon="tag" label="Add tag…" onPress={none} open={false} />
        <PickAction icon="folder" label="Move to…" onPress={none} open={false} />
        <PickDivider />
        <PickAction icon="trash" label="Trash" danger onPress={none} />
      </PickBar>
      <PickBar label="Busy rows" count={5} says="Moving 2 of 5…" busy onClear={none}>
        <PickAction icon="folder" label="Move to…" disabled onPress={none} />
      </PickBar>
      <div style={{ width: 228 }}>
        <PickBar label="Small bar" place="inline" count={2} says="2 pages" onClear={none} clearLabel="Done picking">
          <PickAction iconOnly icon="page-plus" label="Put inside a page" onPress={none} open={false} />
          <PickAction iconOnly icon="move-to" label="Move to a project" onPress={none} open={false} />
          <PickAction iconOnly icon="trash" label="Move to Trash" onPress={none} />
        </PickBar>
      </div>
      <h3>Kbd: one press, two after each other, a word</h3>
      <div className="design-row">
        <Kbd keys="C" />
        <Kbd keys="Mod+K" />
        <Kbd keys="Mod+Shift+P" />
        <Kbd keys="G S" />
        <Kbd keys="Enter" />
      </div>
      <h3>Loading: nothing under 200 ms, then never for less than 300</h3>
      <Waiting />
      <h3>EmptyState: one line, one button, with a picture and with nothing else</h3>
      <div className="design-row" style={{ alignItems: "stretch" }}>
        <EmptyState
          title="Tasks from every project come together here"
          picture={
            <svg viewBox="0 0 120 48" width="120" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M34 10h70M34 24h54M34 38h62" />
              <circle cx="16" cy="10" r="5" />
              <circle cx="16" cy="24" r="5" />
              <circle cx="16" cy="38" r="5" />
            </svg>
          }
          action={{ label: "New task", keys: "C", run: none }}
        />
        <EmptyState icon="search" title="Nothing matches" action={{ label: "Clear the filter", run: none }} />
        <EmptyState title="Nothing here yet" />
      </div>
    </Section>
  );
}
