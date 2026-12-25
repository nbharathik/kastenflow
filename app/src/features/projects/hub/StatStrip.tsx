// What needs a look, as quiet words among the filters: overdue to-dos, reviews
// due and projects nobody touched for long. Each narrows the list to what it counts, and a second
// press lets go. What counts nothing is not there, unless it is what narrows
// the list now.

import { Icon } from "../../../ui/Icon";
import { STALE_DAYS, type Focus, type HubStats } from "./hub-model";

interface Props {
  stats: HubStats;
  focus: Focus | null;
  onFocus(focus: Focus | null): void;
}

export function StatStrip({ stats, focus, onFocus }: Props) {
  const all: { id: Focus; label: string; value: number; title: string }[] = [
    { id: "overdue", label: "overdue", value: stats.overdue, title: `Show the ${stats.projectsOverdue === 1 ? "project" : `${stats.projectsOverdue} projects`} with to-dos past their day` },
    { id: "review", label: stats.reviews === 1 ? "review due" : "reviews due", value: stats.reviews, title: "Show the projects whose review day has come" },
    { id: "stale", label: `untouched for ${STALE_DAYS} days`, value: stats.stale, title: `Show the active projects nobody touched for ${STALE_DAYS} days` },
  ];
  const shown = all.filter((s) => s.value > 0 || s.id === focus);
  if (shown.length === 0) return null;
  return (
    <div role="group" aria-label="Project figures" className="kasten-hub-stats">
      {shown.map(({ id, label, value, title }) => (
        <button key={id} type="button" className="kasten-hub-stat" aria-pressed={focus === id} title={focus === id ? "Show all again" : title} onClick={() => onFocus(focus === id ? null : id)}>
          <span className="kasten-hub-stat-value">{value}</span> {label}
          {focus === id && <Icon name="close" className="size-3" />}
        </button>
      ))}
    </div>
  );
}
