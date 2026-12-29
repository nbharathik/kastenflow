// The line over a chart that says what it draws, "Columns of Pages by status,
// coloured by type", each part a menu that changes it. It is saved with the view.

import type { ChartInterval, ChartKind, ChartMeasure, TagSchema, TagView } from "../../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../../shell/Menu";
import { Icon } from "../../../../ui/Icon";
import { useDecks } from "../../../slides/store";
import { useWorkspace } from "../../../workspace/store";
import { CHART_INTERVALS, CHART_KINDS } from "../../model";
import { groupable, INTERVAL_WORDS, KIND_WORDS, MEASURE_WORDS, numeric, type ChartData } from "./data";

interface Props {
  view: TagView;
  schema: TagSchema | null;
  chart: ChartData;
  /** What the chart is called where it is taken. */
  title: string;
  /** The tag that keeps this view; null when it is another list of pages. */
  saved: string | null;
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

export function ChartHead({ view, schema, chart, title, saved, onChange }: Props) {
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
      <Take chart={chart} title={title} from={saved === null ? null : { tag: saved, view: view.name }} />
    </div>
  );
}

interface TakeProps {
  chart: ChartData;
  title: string;
  from: { tag: string; view: string } | null;
}

/** The chart elsewhere: on a slide, as a picture, as numbers. */
function Take({ chart, title, from }: TakeProps) {
  const decks = useDecks((s) => s.list);
  const nothing = chart.problem !== null;
  const run = (deed: (m: typeof import("./take")) => Promise<void>) => () =>
    void import("./take").then(deed).catch((err: unknown) => useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed"));
  const latest = decks.filter((d) => !d.problem).sort((a, b) => b.modified - a.modified).slice(0, 8);
  const items: MenuEntry[] = [
    {
      label: "Put on a slide",
      icon: <Icon name="present" className="size-4" />,
      disabled: nothing || chart.settings.kind === "number",
      submenu: [{ label: "New presentation", onSelect: run((m) => m.toSlide(null, chart, title, from)) }, ...(latest.length > 0 ? ["divider" as const, ...latest.map((deck) => ({ id: deck.path, label: deck.title, onSelect: run((m) => m.toSlide(deck.path, chart, title, from)) }))] : [])],
    },
    "divider",
    { label: "Copy the numbers", icon: <Icon name="copy" className="size-4" />, disabled: nothing, onSelect: run((m) => m.copyNumbers(chart)) },
    { label: "Save as a picture (PNG)", icon: <Icon name="image" className="size-4" />, disabled: nothing, onSelect: run((m) => m.savePicture(chart, title, "png")) },
    { label: "Save as a drawing (SVG)", icon: <Icon name="download" className="size-4" />, disabled: nothing, onSelect: run((m) => m.savePicture(chart, title, "svg")) },
  ];
  return (
    <Menu label="Use this chart elsewhere" buttonClass="kasten-chart-part is-quiet kasten-chart-take" items={items}>
      <Icon name="upload" className="size-4" />
    </Menu>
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
