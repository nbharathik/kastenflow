// The small menus behind the list's keys and its bar: the status and health of
// what is picked, and the day it is to be looked at again.

import { useId } from "react";

import { dayFrom, nearDay } from "../../../lib/dates";
import { PROJECT_HEALTHS, PROJECT_STATUSES, type ProjectSummary } from "../../../lib/vault/project-types";
import type { MenuEntry } from "../../../shell/Menu";
import { PointMenu } from "../../../shell/PointMenu";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Modal } from "../../../ui/Modal";
import { laterDay } from "../../inbox/queue";
import { changeProjects } from "../state/many";
import { changeProjectState } from "../state/state-actions";
import { stateItems } from "../state/StateChips";
import { healthOfProps, statusOfProps } from "../state/status";
import { pageOf } from "./hub-actions";

export interface Asked {
  /** "day": a day is being picked for the review. */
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

const setReview = (projects: readonly ProjectSummary[], day: string | null) =>
  void changeProjects(projects.map(pageOf), { reviewAfter: day }, (what, many) => (day ? `${what} ${many ? "are" : "is"} up for review ${nearDay(day, dayFrom()).replace(/^(Today|Tomorrow)$/, (word) => word.toLowerCase())}` : `${what} ${many ? "have" : "has"} no review day now`));

export function HubMenus({ asked, onAsk, onClose }: { asked: Asked; onAsk(asked: Asked): void; onClose(): void }) {
  const { projects } = asked;
  if (asked.kind === "day") return <ReviewDay projects={projects} onClose={onClose} />;
  const today = dayFrom();
  const day = (label: string, on: string): MenuEntry => ({ label, hint: nearDay(on, today) === label ? undefined : nearDay(on, today), onSelect: () => setReview(projects, on) });
  const items: MenuEntry[] =
    asked.kind === "status"
      ? statusItems(projects)
      : [
          { heading: "Review" },
          day("Tomorrow", laterDay("tomorrow", today)),
          day("In a week", laterDay("week", today)),
          day("In a month", laterDay("month", today)),
          { label: "Pick a day…", onSelect: () => onAsk({ ...asked, kind: "day" }) },
          ...(projects.some((s) => s.reviewAfter) ? (["divider", { label: "Clear the review day", onSelect: () => setReview(projects, null) }] as MenuEntry[]) : []),
        ];
  return (
    <PointMenu
      x={asked.x}
      y={asked.y}
      label={`${asked.kind === "status" ? "Status" : "Review day"} of ${namesOf(projects)}`}
      items={items}
      onClose={onClose}
    />
  );
}

function ReviewDay({ projects, onClose }: { projects: readonly ProjectSummary[]; onClose(): void }) {
  const title = useId();
  const was = projects.length === 1 ? (projects[0]!.reviewAfter ?? "") : "";
  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog">
      <h2 id={title} className="kasten-hub-new-title">
        Review {namesOf(projects)} on
      </h2>
      <DateField label="Review day" value={was} autoFocus onChange={(day) => (setReview(projects, day), onClose())} />
      <div className="ui-dialog-foot">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}
