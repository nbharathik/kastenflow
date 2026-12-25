// The line over a chart that says what it draws, "Columns of Pages by status,
// coloured by type", each part a menu that changes it. It is saved with the view.

import type { ChartInterval, ChartKind, ChartMeasure, TagSchema, TagView } from "../../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../../shell/Menu";
import { Icon } from "../../../../ui/Icon";
import { CHART_INTERVALS, CHART_KINDS } from "../../model";
import { groupable, INTERVAL_WORDS, KIND_WORDS, MEASURE_WORDS, numeric, type ChartData } from "./data";

interface Props {
  view: TagView;
  schema: TagSchema | null;
  chart: ChartData;
  onChange(next: TagView): void;
}

/** The view with some settings changed; one that is undefined goes from the file. */
export function withChart(view: TagView, patch: Partial<Pick<TagView, "chart" | "measure" | "value" | "group_by" | "interval" | "color_by">>): TagView {
  const next: TagView = { ...view };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next;
}

export function ChartHead({ view, schema, chart, onChange }: Props) {
  const { settings, drawing, what } = chart;
  const set = (patch: Parameters<typeof withChart>[1]) => onChange(withChart(view, patch));
  const fields = groupable(view, schema);
  const numbers = numeric(schema);
  const kinds: MenuEntry[] = CHART_KINDS.map((kind: ChartKind) => ({ label: KIND_WORDS[kind], checked: settings.kind === kind, onSelect: () => set({ chart: kind }) }));
  const measures: MenuEntry[] = [
    { label: "Number of pages", checked: settings.measure === "count", onSelect: () => set({ measure: undefined, value: undefined }) },
    ...numbers.map(
      ({ key }): MenuEntry => ({
        label: key,
        checked: settings.value === key,
        submenu: (Object.keys(MEASURE_WORDS) as Exclude<ChartMeasure, "count">[]).map((measure) => ({ label: MEASURE_WORDS[measure], checked: settings.value === key && settings.measure === measure, onSelect: () => set({ measure, value: key }) })),
      }),
    ),
  ];
  const groups: MenuEntry[] = fields.map((f) => ({ label: f.label, checked: settings.groupBy === f.key, onSelect: () => set({ group_by: f.key, ...(view.color_by === f.key ? { color_by: undefined } : {}) }) }));
  const intervals: MenuEntry[] = CHART_INTERVALS.map((interval: ChartInterval) => ({ label: INTERVAL_WORDS[interval], checked: settings.interval === interval, onSelect: () => set({ interval }) }));
  const colours: MenuEntry[] = [
    { label: "One colour", checked: settings.colorBy === null, onSelect: () => set({ color_by: undefined }) },
    ...fields.filter((f) => f.key !== settings.groupBy).map((f): MenuEntry => ({ label: f.label, checked: settings.colorBy === f.key, onSelect: () => set({ color_by: f.key }) })),
  ];
  const nameOf = (key: string | null) => fields.find((f) => f.key === key)?.label ?? "…";
  const grouped = settings.kind !== "number";
  const coloured = grouped && settings.kind !== "pie" && settings.kind !== "ring";
  return (
    <div className="kasten-chart-head" role="group" aria-label="What the chart draws">
      <Part name="Kind of chart" now={KIND_WORDS[settings.kind]} items={kinds} />
      <Part name="What is measured" now={what} items={measures} />
      {grouped && (
        <>
          <span>by</span>
          <Part name="Group by" now={nameOf(settings.groupBy)} items={groups} />
          {drawing.time && <Part name="Each mark is a" now={INTERVAL_WORDS[settings.interval].toLowerCase()} items={intervals} />}
        </>
      )}
      {coloured && <Part name="Colour by" now={settings.colorBy ? `Colour: ${nameOf(settings.colorBy)}` : "Colour"} items={colours} quiet={settings.colorBy === null} />}
    </div>
  );
}

function Part({ name, now, items, quiet = false }: { name: string; now: string; items: MenuEntry[]; quiet?: boolean }) {
  return (
    <Menu label={`${name}: ${now}`} align="left" buttonClass={`kasten-chart-part${quiet ? " is-quiet" : ""}`} items={items}>
      <span>{now}</span>
      <Icon name="chevron-down" className="size-3" />
    </Menu>
  );
}
