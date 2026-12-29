// One part of a widget: its kind's component, in a boundary of its own, so
// that a part that cannot be drawn shows its text and the rest lives on.

import { Component, memo, useContext, useMemo, type ComponentType, type ReactNode } from "react";

import { FormPart } from "../../forms/FormPart";
import type { Part } from "../model/types";
import { WidgetContext, type PartProps } from "./host";
import { linesOf } from "./lines-of";
import { LiveContext, usePartScope } from "./live";
import { BoxPart } from "./parts/Box";
import { ButtonPart } from "./parts/Button";
import { ChartPart } from "./parts/Chart";
import { ChoicePart } from "./parts/Choice";
import { ClockPart } from "./parts/Clock";
import { ColumnsPart } from "./parts/Columns";
import { CountdownPart } from "./parts/Countdown";
import { CounterPart } from "./parts/Counter";
import { FieldPart } from "./parts/Field";
import { HabitPart } from "./parts/Habit";
import { ListPart } from "./parts/List";
import { NumberPart } from "./parts/Number";
import { ProgressPart } from "./parts/Progress";
import { SliderPart } from "./parts/Slider";
import { StepsPart } from "./parts/Steps";
import { SumPart } from "./parts/Sum";
import { TablePart } from "./parts/Table";
import { TabsPart } from "./parts/Tabs";
import { TextPart } from "./parts/Text";

let table: Readonly<Record<string, ComponentType<PartProps>>> | null = null;

/** The table from kind to component, made when it is first asked for: the parts that hold others import this file too. */
const kinds = (): Readonly<Record<string, ComponentType<PartProps>>> =>
  (table ??= {
    clock: ClockPart,
    countdown: CountdownPart,
    counter: CounterPart,
    progress: ProgressPart,
    button: ButtonPart,
    list: ListPart,
    number: NumberPart,
    habit: HabitPart,
    chart: ChartPart,
    box: BoxPart,
    columns: ColumnsPart,
    tabs: TabsPart,
    text: TextPart,
    table: TablePart,
    slider: SliderPart,
    choice: ChoicePart,
    field: FieldPart,
    steps: StepsPart,
    sum: SumPart,
    form: FormPart,
  });

const Raw = ({ part }: { part: Part }) => <pre className="kasten-w-raw">{linesOf(part).join("\n")}</pre>;

class PartBoundary extends Component<{ part: Part; children: ReactNode }, { failed: Part | true | null }> {
  override state: { failed: Part | true | null } = { failed: null };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // Tried again as soon as the part is another one.
  static getDerivedStateFromProps(props: { part: Part }, state: { failed: Part | true | null }) {
    if (state.failed === true) return { failed: props.part };
    return state.failed && state.failed !== props.part ? { failed: null } : null;
  }

  override componentDidCatch(error: Error): void {
    console.error(`The part “${this.props.part.kind}” of a widget failed:`, error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="kasten-w-part">
        <Raw part={this.props.part} />
        <p className="kasten-w-problem is-shown">This part could not be drawn</p>
      </div>
    );
  }
}

export const PartView = memo(function PartView({ part }: PartProps) {
  const scope = usePartScope(useContext(LiveContext));
  const Kind = Object.hasOwn(kinds(), part.kind) ? kinds()[part.kind] : undefined;
  // The very same element while the part is the same: only a new scope draws it again.
  const drawn = useMemo(() => <PartBoundary part={part}>{Kind ? <Kind part={part} /> : <Raw part={part} />}</PartBoundary>, [part, Kind]);
  // Without a widget round it (a part drawn alone), what is given above counts.
  return scope ? <WidgetContext.Provider value={scope}>{drawn}</WidgetContext.Provider> : drawn;
});

/** The parts inside a part, one under the other or side by side as `className` says. */
export function PartList({ parts }: { parts: readonly Part[] }) {
  return parts.map((part, i) => <PartView key={`${i}:${part.kind}`} part={part} />);
}
