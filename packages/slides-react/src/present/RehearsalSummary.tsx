// What a rehearsal came to: the time on each slide beside the time on the same slide in the last run, and the choice to keep the run or
// let it go. It is also how a run in the list of past rehearsals is read (`readOnly`).

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useEffect, useRef } from "react";

import type { RehearsalRecord, RunComparison } from "./rehearsal.ts";
import { type PaceRow, type PaceSummary, headline, paceOf } from "./rehearsal-pace.ts";
import { deltaText, durationText } from "./rehearsal-text.ts";
import "./rehearsal.css";

export interface RehearsalSummaryProps {
  deck: Pick<Deck, "slides">;
  record: RehearsalRecord;
  comparison: RunComparison;
  /** The run has been kept. */
  saved?: boolean;
  /** Why it could not be kept. */
  error?: string | null;
  /** Keeps the run, or discards it. Without them the summary only shows. */
  onSave?: () => void;
  onDiscard?: () => void;
  /** Drawn in the flow of a dialog of the editor, not over the presenter's view. */
  inline?: boolean;
}

/** What a slide's line says of it against the plan: how far over or under, and the pace when it was off. */
function paceLine(row: PaceRow | undefined): string {
  if (!row) return "";
  const parts: string[] = [];
  if (row.status === "over" || row.status === "under") parts.push(`${durationText(Math.abs(row.deltaMs ?? 0))} ${row.status === "over" ? "over" : "under"} (plan ${durationText(row.plannedMs ?? 0)})`);
  if (row.tempo === "fast" || row.tempo === "slow") parts.push(`${row.tempo === "fast" ? "fast" : "slow"}, ${row.wordsPerMinute} words a minute`);
  return parts.join(", ");
}

/** The words for how the whole run went against its plan. */
function wholeLine(pace: PaceSummary): string {
  const off = pace.deltaMs === 0 ? "on the plan" : `${durationText(Math.abs(pace.deltaMs))} ${pace.deltaMs > 0 ? "over" : "under"}`;
  return `${pace.fromTarget ? "Planned from the time aimed for" : "Planned from the speaker notes"}: ${durationText(pace.plannedMs)} in all, ${off}.`;
}

/** As a time is shown, so that the difference between two of them is the one a person works out from the line. */
const wholeSeconds = (ms: number): number => Math.round(ms / 1000) * 1000;

export function RehearsalSummary({ deck, record, comparison, saved = false, error = null, onSave, onDiscard, inline = false }: RehearsalSummaryProps): JSX.Element {
  const numbers = new Map(deck.slides.map((slide, i) => [slide.id, i + 1]));
  const steps = new Map(record.slides.map((slide) => [slide.id, slide.steps]));
  const pace = paceOf(deck, record);
  const paces = new Map(pace.rows.map((row) => [row.id, row]));
  // The run is over: Enter keeps it.
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!inline) first.current?.focus({ preventScroll: true });
  }, [inline, saved]);
  const hasPrevious = comparison.rows.some((row) => row.previousMs !== undefined);
  return (
    <section className={`ks-pv-summary${inline ? " is-inline" : ""}`} role={inline ? "region" : "dialog"} aria-label="Rehearsal summary">
      <h2 className="ks-pv-heading">How the rehearsal went</h2>
      <p className="ks-pv-summary-total">
        Total <strong>{durationText(record.totalMs)}</strong>
        {record.targetMs !== undefined ? <> of {durationText(record.targetMs)} aimed for</> : null}
      </p>
      {comparison.rows.length > 0 ? (
        <p className="ks-pv-pace-head">
          {headline(pace)}
          {pace.over + pace.under + pace.on > 0 ? <span className="ks-pv-splits">{wholeLine(pace)}</span> : null}
        </p>
      ) : null}
      {comparison.rows.length === 0 ? (
        <p className="ks-pv-none">No slide was timed.</p>
      ) : (
        <table className="ks-pv-table">
          <thead>
            <tr>
              <th scope="col">Slide</th>
              <th scope="col">Time</th>
              <th scope="col">Against the plan</th>
              {hasPrevious ? <th scope="col">Last time</th> : null}
            </tr>
          </thead>
          <tbody>
            {comparison.rows.map((row) => {
              const against = paces.get(row.id);
              const splits = (steps.get(row.id) ?? []).filter((split) => split.ms > 0);
              return (
                <tr key={row.id}>
                  <th scope="row">
                    <span className="ks-pv-slide-name">
                      {numbers.get(row.id) ?? ""}. {row.title}
                    </span>
                    {splits.length > 1 ? <span className="ks-pv-splits">Step by step: {splits.map((split) => durationText(split.ms)).join(", ")}</span> : null}
                  </th>
                  <td>{durationText(row.ms)}</td>
                  <td className={against?.status === "over" ? "is-longer" : against?.status === "under" ? "is-shorter" : ""}>{paceLine(against) || (against?.status === "on" ? "on time" : "")}</td>
                  {hasPrevious ? <td>{row.previousMs === undefined ? "" : `${durationText(row.previousMs)} (${deltaText(wholeSeconds(row.ms) - wholeSeconds(row.previousMs))})`}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {!hasPrevious ? <p className="ks-pv-none">There is no earlier run to compare with.</p> : null}
      {comparison.outdated ? <p className="ks-pv-warning">The last run was of an earlier version of this deck, so only the slides they share are compared. It is marked outdated.</p> : null}
      {error ? (
        <p className="ks-pv-warning" role="alert">
          {error}
        </p>
      ) : null}
      {onSave || onDiscard ? (
        <div className="ks-pv-controls">
          {saved ? (
            <>
              <span role="status" className="ks-pv-saved">
                Saved
              </span>
              <button ref={first} type="button" className="ks-pv-button" onClick={onDiscard}>
                Close
              </button>
            </>
          ) : (
            <>
              <button ref={first} type="button" className="ks-pv-button is-primary" onClick={onSave}>
                Save
              </button>
              <button type="button" className="ks-pv-button" onClick={onDiscard}>
                Discard
              </button>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
