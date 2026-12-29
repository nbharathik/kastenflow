// The small menus behind the keys and the bar of the page of all projects:
// the status and health of what is picked, and its deadline.

import { useId } from "react";

import { addDays, dayFrom, dayOf, nearDay } from "../../../lib/dates";
import { PROJECT_HEALTHS, PROJECT_STATUSES, type ProjectSummary } from "../../../lib/vault/project-types";
import type { MenuEntry } from "../../../shell/Menu";
import { PointMenu } from "../../../shell/PointMenu";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Modal } from "../../../ui/Modal";
import { changeProjects } from "../state/many";
import { changeProjectState } from "../state/state-actions";
import { stateItems } from "../state/StateChips";
import { healthOfProps, statusOfProps } from "../state/status";
import { pageOf } from "./hub-actions";
import { dueKeyOf, setDeadlines } from "./page/step-actions";

export interface Asked {
  /** "day": a day is being picked for the deadline. */
  kind: "status" | "date" | "day";
  projects: ProjectSummary[];
  x: number;
  y: number;
}

const namesOf = (projects: readonly ProjectSummary[]) => (projects.length === 1 ? projects[0]!.title : `${projects.length} projects`);

function statusItems(projects: readonly ProjectSummary[]): MenuEntry[] {
  const pages = projects.map(pageOf);
  const [one] = pages;
  if (pages.length === 1 && one) return stateItems({ status: statusOfProps(one.props), health: healthOfProps(one.props) }, (change) => void changeProjectState(one, change));
  return [
    ...PROJECT_STATUSES.map((status) => ({ label: `Status: ${status}`, onSelect: () => void changeProjects(pages, { status }, (what, many) => `${what} ${many ? "are" : "is"} now ${status}`) })),
    "divider",
    ...PROJECT_HEALTHS.map((health) => ({ label: `Health: ${health}`, onSelect: () => void changeProjects(pages, { health }, (what, many) => `${what} ${many ? "are" : "is"} ${health}`) })),
    { label: "Clear health", onSelect: () => void changeProjects(pages, { health: null }, (what) => `Cleared the health of ${what}`) },
  ];
}

const dayWords = (day: string) => nearDay(day, dayFrom()).replace(/^(Today|Tomorrow)$/, (word) => word.toLowerCase());
const put = (projects: readonly ProjectSummary[], day: string | null) => void setDeadlines(projects.map(pageOf), day, day ? dayWords(day) : "");
const deadlineOf = (s: ProjectSummary) => {
  const { props } = pageOf(s);
  return dayOf(props[dueKeyOf(props)]);
};

export function HubMenus({ asked, onAsk, onClose }: { asked: Asked; onAsk(asked: Asked): void; onClose(): void }) {
  const { projects } = asked;
  if (asked.kind === "day") return <PickDay projects={projects} onClose={onClose} />;
  const today = dayFrom();
  const day = (label: string, on: string): MenuEntry => ({ label, hint: nearDay(on, today) === label ? undefined : nearDay(on, today), onSelect: () => put(projects, on) });
  const items: MenuEntry[] =
    asked.kind === "status"
      ? statusItems(projects)
      : [
          { heading: "Deadline" },
          day("Tomorrow", addDays(today, 1)),
          day("In a week", addDays(today, 7)),
          day("In two weeks", addDays(today, 14)),
          day("In four weeks", addDays(today, 28)),
          { label: "Pick a day…", onSelect: () => onAsk({ ...asked, kind: "day" }) },
          ...(projects.some((s) => deadlineOf(s) !== null) ? (["divider", { label: "No deadline", onSelect: () => put(projects, null) }] as MenuEntry[]) : []),
        ];
  return <PointMenu x={asked.x} y={asked.y} label={`${asked.kind === "status" ? "Status" : "Deadline"} of ${namesOf(projects)}`} items={items} onClose={onClose} />;
}

function PickDay({ projects, onClose }: { projects: readonly ProjectSummary[]; onClose(): void }) {
  const title = useId();
  const was = projects.length === 1 ? (deadlineOf(projects[0]!) ?? "") : "";
  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog">
      <h2 id={title} className="kasten-hub-new-title">
        Deadline of {namesOf(projects)}
      </h2>
      <DateField label="Deadline" value={was} autoFocus onChange={(day) => (put(projects, day), onClose())} />
      <div className="ui-dialog-foot">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}
