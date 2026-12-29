import { type JSX, useEffect, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { type ChartChanges, type ReadAgain, changesOf, columnsOf, differing, followsTable, placeName, readAgain, sameNumbers, takeFrom, unlink, wordsOf } from "./source.ts";
import { type ChartElement, chosenChart } from "./state.ts";
import "./chart-sheet.css";

/** A small table to read, with the cells that differ marked. */
function Numbers({ title, rows, marked }: { title: string; rows: string[][]; marked: ReadonlySet<string> }): JSX.Element {
  const [head = [], ...body] = rows;
  const look = (r: number, c: number): string | undefined => (marked.has(`${r},${c}`) ? "is-changed" : undefined);
  const words = (r: number, c: number, cell: string): JSX.Element => (
    <>
      {cell}
      {marked.has(`${r},${c}`) ? <span className="ks-chs-hidden"> (changed)</span> : null}
    </>
  );
  return (
    <section className="ks-chs-side" aria-label={title}>
      <h3>{title}</h3>
      <div className="ks-chs-scroll" tabIndex={0} role="group" aria-label={`${title}, table`}>
        <table>
          <thead>
            <tr>{head.map((cell, c) => (c === 0 ? <td key={c} /> : <th key={c} scope="col" className={look(0, c)}>{words(0, c, cell)}</th>))}</tr>
          </thead>
          <tbody>
            {body.map((row, r) => (
              <tr key={r}>{row.map((cell, c) => (c === 0 ? <th key={c} scope="row" className={look(r + 1, 0)}>{words(r + 1, 0, cell)}</th> : <td key={c} className={look(r + 1, c)}>{words(r + 1, c, cell)}</td>))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Compared({ changes }: { changes: ChartChanges }): JSX.Element {
  const [was, now] = [wordsOf(changes.was), wordsOf(changes.now)];
  return (
    <>
      <div className="ks-chs-both">
        <Numbers title="On the slide" rows={was} marked={differing(was, now)} />
        <Numbers title="In the table now" rows={now} marked={differing(now, was)} />
      </div>
      {changes.byHand ? <p className="ks-chs-note">Numbers were changed on the slide by hand. Update replaces them.</p> : null}
      {changes.note ? <p className="ks-chs-note">{changes.note}</p> : null}
    </>
  );
}

/** The numbers of a chart beside those its table has now. Nothing changes until Update is pressed; that is one step of undo. */
export function ChartChangesDialog({ session, onClose }: DialogProps): JSX.Element {
  // The chart as it was when the dialog opened: what is compared is what is replaced.
  const [chart] = useState<ChartElement | null>(() => chosenChart(session));
  const [read, setRead] = useState<ReadAgain | null>(null);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!followsTable(chart)) return;
    let live = true;
    const timer = setTimeout(() => setSlow(true), 200);
    readAgain(session.host, chart.source)
      .catch((thrown: unknown): ReadAgain => ({ ok: false, why: thrown instanceof Error ? thrown.message : String(thrown) }))
      .then((answer) => live && setRead(answer));
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [session, chart]);

  const linked = followsTable(chart) ? chart : null;
  const changes = linked && read?.ok ? changesOf(linked, read.found) : null;
  const same = changes !== null && sameNumbers(changes.was, changes.now);
  const update = (): void => {
    if (linked && read?.ok) takeFrom(session, linked, read.found, columnsOf(linked.source, read.found.table));
    onClose();
  };

  return (
    <Dialog
      title={linked ? `Numbers from ${placeName(linked.source)}` : "Update numbers"}
      width={720}
      onClose={onClose}
      footer={
        <>
          {linked ? (
            <TextButton
              className="ks-chs-quiet ks-chs-unlink"
              onClick={() => {
                unlink(session, linked);
                onClose();
              }}
            >
              Unlink
            </TextButton>
          ) : null}
          <TextButton onClick={onClose}>Keep as it is</TextButton>
          <TextButton primary disabled={changes === null || same} onClick={update}>
            Update
          </TextButton>
        </>
      }
    >
      {!linked ? <p className="ks-chs-note">Select a chart that takes its numbers from a table.</p> : null}
      {linked && !read && slow ? <p className="ks-chs-note">Reading the table…</p> : null}
      {read && !read.ok ? (
        <p className="ks-chs-note" role="alert">
          {read.why} The chart stays as it is.
        </p>
      ) : null}
      {same ? <p className="ks-chs-note">The chart has the numbers the table has now.</p> : null}
      {changes && !same ? <Compared changes={changes} /> : null}
    </Dialog>
  );
}
