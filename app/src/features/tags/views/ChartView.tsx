// A view's pages as a chart: what it draws and by what stands in one line over
// it, each a menu; a press on a mark, or Enter, lists its pages beside it.

import "./chart/chart.css";

import { useCallback, useMemo, useRef, useState } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { figure } from "../../widgets/model/figure";
import { ChartDrawn, type DrawnAs } from "../../widgets/view/parts/ChartDrawn";
import { viewsOf } from "../model";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { ChartHead } from "./chart/ChartHead";
import { chartOf } from "./chart/data";
import { titlesFrom } from "./chart/saved";
import { ListView } from "./ListView";
import type { ViewProps } from "./types";

const say = (value: number) => figure(value);
const HEIGHT = 300;
const HEIGHT_IN_PAGE = 220;

export function ChartView(props: ViewProps) {
  // Another view is another chart: nothing in hand, nothing open beside it.
  return <Charted key={`${props.tag} ${props.view.name}`} {...props} />;
}

function Charted(props: ViewProps) {
  const { view, schema, notes, onChange, bare } = props;
  const weekStart = usePrefs((s) => s.weekStart);
  const vault = useWorkspace((s) => s.notes);
  const relates = schema?.properties.some((p) => p.type === "relation" && (p.key === view.group_by || p.key === view.color_by)) ?? false;
  // Only a relation needs the other pages: another page's change then draws nothing again.
  const named = relates ? vault : null;
  const chart = useMemo(
    () =>
      chartOf(notes, view, schema, {
        weekStart,
        titleOf: named ? titlesFrom(named) : undefined,
      }),
    [notes, view, schema, weekStart, named],
  );
  const { settings, drawing, spots, whole, what, problem } = chart;
  const root = useRef<HTMLDivElement>(null);
  /** The group whose pages are listed, by its name: it stays the same one when a page joins or leaves. */
  const [open, setOpen] = useState<string | null>(null);
  const spot = open === null ? undefined : spots.find((s) => s.title === open);
  const show = useCallback((at: number) => setOpen((was) => (was === spots[at]?.title ? null : (spots[at]?.title ?? null))), [spots]);
  const close = () => {
    setOpen(null);
    root.current?.querySelector<HTMLElement>(".kasten-w-chart-plot")?.focus();
  };
  const title = props.label ?? `${view.name}, ${what.toLowerCase()} by ${settings.groupBy ?? "nothing"}`;

  return (
    <div ref={root} className="kasten-chart">
      {!bare && <ChartHead view={view} schema={schema} chart={chart} title={props.label ?? `${view.name} of #${props.tag}`} saved={isSaved(schema, view) ? props.tag : null} onChange={onChange} />}
      <div className={`kasten-chart-both${spot ? " has-pages" : ""}`}>
        <div className="kasten-chart-main kasten-w-chart">
          {problem ? (
            <p className="kasten-tag-empty">{problem}</p>
          ) : settings.kind === "number" ? (
            <p className="kasten-chart-number">
              <strong>{whole === null ? "–" : say(whole)}</strong>
              <span>{what}</span>
            </p>
          ) : (
            <ChartDrawn drawing={drawing} as={settings.kind as DrawnAs} title={title} say={say} height={bare ? HEIGHT_IN_PAGE : HEIGHT} stack={settings.measure === "count" || settings.measure === "sum"} onOpen={show} numbers={view.numbers === true} nameOf={settings.groupBy ?? "Name"} />
          )}
        </div>
        {spot && (
          <section
            className="kasten-chart-pages"
            aria-label={`Pages: ${spot.title}`}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.defaultPrevented) return;
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
          >
            <header>
              <h3 title={spot.title}>{spot.title}</h3>
              <span>{spot.notes.length.toLocaleString()}</span>
              <IconButton icon="close" size="sm" label="Close the list" onClick={close} />
            </header>
            <Listed props={props} name={spot.title} notes={spot.notes} />
          </section>
        )}
      </div>
    </div>
  );
}

/** Whether it is a view a tag's file keeps, which a slide can find again. */
const isSaved = (schema: TagSchema | null, view: TagView): boolean => (schema?.path ?? "") !== "" && viewsOf(schema).some((v) => v.name === view.name && v.type === "chart");

/** The pages of one group, with everything a list of pages can do. */
function Listed({ props, name, notes }: { props: ViewProps; name: string; notes: readonly NoteMeta[] }) {
  const view = useMemo<TagView>(() => ({ name: `${props.view.name} ${name}`, type: "list", columns: props.view.value ? [props.view.value] : [], ...(props.view.scope !== undefined ? { scope: props.view.scope } : {}) }), [props.view.name, props.view.value, props.view.scope, name]);
  const mine = useMemo(() => [...notes], [notes]);
  return <ListView {...props} view={view} notes={mine} label={`Pages: ${name}`} bare inPage={false} reorder={undefined} />;
}
