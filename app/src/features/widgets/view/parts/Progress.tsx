import "./live.css";

import { memo, useEffect, type CSSProperties } from "react";

import { useWorkspace } from "../../../workspace/store";
import { doneOnPage, useProjectDone, type Done } from "../../data/progress";
import { useWanted } from "../../data/wanted";
import { figure } from "../../model/sums";
import { num, one, pick } from "../../model/table";
import type { Part } from "../../model/types";
import { useWidget, type PartProps } from "../host";
import { Title } from "./Title";

/** A bar that fills up: with a number of its own, or with the to-dos of a page or a project. */
export const ProgressPart = memo(function ProgressPart({ part }: PartProps) {
  const from = pick(part, "from");
  return (
    <div className="kasten-w-progress">
      <Title text={part.title} />
      {from === "page" ? <OfPage part={part} /> : from === "project" ? <OfProject part={part} /> : <OwnValue part={part} />}
    </div>
  );
});

const PERCENT = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 0 });
const shareOf = (value: number, goal: number) => (goal > 0 ? Math.min(1, Math.max(0, value / goal)) : 0);

const words = (value: number, goal: number, unit: string | undefined) => `${figure(value)} of ${figure(goal, { unit })} · ${PERCENT.format(goal > 0 ? value / goal : 0)}`;

function OwnValue({ part }: { part: Part }) {
  const { host } = useWidget();
  const goal = num(part, "goal") ?? 100;
  const wanted = useWanted(num(part, "value") ?? 0, (value) => host.change(part.path, { value: String(value) }, { gather: true }));
  const said = words(wanted.value, goal, one(part, "unit"));
  return (
    <>
      {host.editable && goal > 0 ? (
        <input
          type="range"
          className="kasten-w-progress-range"
          aria-label={part.title || "Progress"}
          aria-valuetext={said}
          min={0}
          max={goal}
          step={goal >= 10 ? 1 : goal / 100}
          value={Math.min(goal, Math.max(0, wanted.value))}
          style={{ "--at": shareOf(wanted.value, goal) } as CSSProperties}
          onChange={(event) => wanted.set(Number(event.target.value))}
        />
      ) : (
        <Bar name={part.title} share={shareOf(wanted.value, goal)} said={said} />
      )}
      <div className="kasten-w-fact">{said}</div>
    </>
  );
}

function Bar({ name, share, said }: { name: string; share: number; said: string }) {
  return (
    <div className="kasten-w-bar" role="progressbar" aria-label={name || "Progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={said}>
      <span style={{ transform: `scaleX(${share})` }} />
    </div>
  );
}

/** To-dos that are done, of all there are; the sums are told how many. */
function Counted({ part, found }: { part: Part; found: Done }) {
  const { tell } = useWidget();
  const { done, all } = found;
  const { path } = part;
  useEffect(() => {
    tell(path, done);
  }, [tell, path, done]);
  const said = all === 0 ? "No to-dos yet" : words(done, all, one(part, "unit") ?? (all === 1 ? "to-do" : "to-dos"));
  return (
    <>
      <Bar name={part.title} share={shareOf(done, all)} said={said} />
      <div className="kasten-w-fact">{said}</div>
    </>
  );
}

function OfPage({ part }: { part: Part }) {
  const { host } = useWidget();
  // The page's text is asked for again when any note was saved.
  useWorkspace((s) => s.notes);
  return <Counted part={part} found={doneOnPage(host.pageBody())} />;
}

function OfProject({ part }: { part: Part }) {
  const { host } = useWidget();
  const found = useProjectDone(one(part, "project"), host.pagePath);
  if (found && "all" in found) return <Counted part={part} found={found} />;
  return (
    <>
      <div className="kasten-w-bar" aria-hidden="true" />
      <div className="kasten-w-fact">{found ? found.problem : "\u00a0"}</div>
    </>
  );
}
