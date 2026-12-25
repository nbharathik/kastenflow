// What a view shows whose pages lack the property it is made of: one line, and
// one button that adds it and shows the view with it at once. The other
// properties stay as they are, and one Undo takes both steps back.

import type { PropDef, TagView } from "../../../lib/vault/types";
import type { IconName } from "../../../ui/Icon";
import { EmptyState } from "../../../ui/States";
import { schemaOf } from "../../panel/properties/schemas";
import { useWorkspace } from "../../workspace/store";
import { useTags } from "../store";
import type { ViewProps } from "./types";

export type MissingProps = Pick<ViewProps, "tag" | "schema" | "view" | "onChange" | "add" | "saveProperties">;

const STATUS: PropDef = { key: "status", type: "select", options: ["Todo", "Doing", "Done"] };
const date = (key: string): PropDef => ({ key, type: "date", options: [] });

/** `def` under a name that no property has yet, however it is written. */
export function named(def: PropDef, taken: readonly PropDef[]): PropDef {
  const known = new Set(taken.map((p) => p.key.toLowerCase()));
  let [key, n] = [def.key, 2];
  while (known.has(key.toLowerCase())) key = `${def.key} ${n++}`;
  return { ...def, key };
}

/** The timeline's two dates: those there are, and what is to be added for the rest. */
export function datesFor(properties: readonly PropDef[]): { start: PropDef; end: PropDef; added: PropDef[] } {
  const dates = properties.filter((p) => p.type === "date");
  const start = dates[0] ?? named(date("start"), properties);
  const end = dates[1] ?? named(date("due"), [...properties, start]);
  return { start, end, added: [start, end].filter((def) => !dates.includes(def)) };
}

/** Adds `added` to the properties and shows the view as `next`, with one Undo for both. */
export async function addProperties({ tag, schema, view, onChange, saveProperties }: MissingProps, added: readonly PropDef[], next: TagView, said: string): Promise<void> {
  const save = saveProperties ?? ((all: PropDef[]) => useTags.getState().saveProperties(tag, all));
  // The tag's as they are at that moment; another source gives its own.
  const known = () => (saveProperties ? (schema?.properties ?? []) : (schemaOf(useTags.getState().schemas, tag)?.properties ?? []));
  /** The view as it was, whatever else changed in the others since. */
  const showAgain = async (shown: TagView) => {
    if (saveProperties) return onChange(shown);
    const now = schemaOf(useTags.getState().schemas, tag);
    if (now?.views.some((v) => v.name === view.name)) await useTags.getState().saveViews(now.name, (now.views as unknown as TagView[]).map((v) => (v.name === view.name ? shown : v)));
  };
  if (added.length > 0 && !(await save([...known(), ...added]))) return;
  onChange(next);
  useWorkspace.getState().toast(said, {
    label: "Undo",
    async run() {
      await showAgain(view);
      const gone = new Set(added.map((p) => p.key));
      return added.length === 0 || save(known().filter((p) => !gone.has(p.key)));
    },
  });
}

function Missing({ icon, title, button, run, can }: { icon: IconName; title: string; button: string; run(): Promise<void>; can: boolean }) {
  return <EmptyState icon={icon} title={title} action={can ? { label: button, run: () => void run() } : undefined} />;
}

/** Whether the pages' properties are described somewhere this can write: by a tag, or by a source that says how. */
const canAdd = ({ add, saveProperties }: MissingProps) => saveProperties !== undefined || add === undefined;

/** For a board: a status to make columns of. */
export function MissingStatus(props: MissingProps) {
  const run = () => {
    const def = named(STATUS, props.schema?.properties ?? []);
    return addProperties(props, [def], { ...props.view, group_by: def.key }, "Added a Status: Todo, Doing and Done");
  };
  return <Missing icon="kanban" title="A board has a column for each status, and these pages have none yet" button="Add a Status" run={run} can={canAdd(props)} />;
}

/** For a timeline: the days a page starts and is due. */
export function MissingDates(props: MissingProps) {
  const run = () => {
    const { start, end, added } = datesFor(props.schema?.properties ?? []);
    return addProperties(props, added, { ...props.view, start: start.key, end: end.key }, "Added Start and Due");
  };
  return <Missing icon="calendar-days" title="A timeline shows when pages start and are due, and these have no dates yet" button="Add Start and Due" run={run} can={canAdd(props)} />;
}

/** For a calendar: a day to stand on. */
export function MissingDate(props: MissingProps) {
  const run = () => {
    const def = named(date("date"), props.schema?.properties ?? []);
    return addProperties(props, [def], { ...props.view, date: def.key }, "Added a date");
  };
  return <Missing icon="calendar" title="A calendar shows pages on their day, and these have no date yet" button="Add a date" run={run} can={canAdd(props)} />;
}

/** Whether a calendar of these pages has no day to put them on. */
export const lacksDate = (schema: ViewProps["schema"]): boolean => !schema?.properties.some((p) => p.type === "date" || p.type === "formula");
