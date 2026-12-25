// A page's change as the page reads: what was taken out and put in, drawn as
// headings, lists and paragraphs, with the text around it. The change line by
// line stays one button away.

import "./story-change.css";

import { useMemo, useState } from "react";

import { ReadableText } from "../panel/history/ReadableText";
import type { DiffLine } from "./diff";
import { DiffStats, DiffView } from "./DiffView";
import { blockRuns } from "./page-blocks";
import { QUIET } from "./ui";
import { count } from "./words";

interface PageChangeProps {
  /** The page's name, for screen readers. */
  title: string;
  /** The texts without their frontmatter; null where there was no page. */
  before: string | null;
  after: string | null;
  /** The same change line by line. */
  lines: DiffLine[];
}

export function PageChange({ title, before, after, lines }: PageChangeProps) {
  const [byLine, setByLine] = useState(false);
  const whole = before === null || after === null;
  const runs = useMemo(() => (whole ? [] : blockRuns(before, after)), [whole, before, after]);
  // Spacing alone changed: there is nothing to see as a page, only as lines.
  const only = !whole && runs.every((run) => run.kind === "same");
  const asLines = byLine || only;
  return (
    <div>
      {asLines ? (
        <div className="max-h-96 overflow-auto">
          <DiffView lines={lines} mode="unified" context={2} limit={200} label={`Changes to ${title}`} />
        </div>
      ) : (
        <div className="kr-page-change" role="group" aria-label={`Changes to ${title}`} tabIndex={0}>
          {whole ? (
            <ReadableText markdown={after ?? before ?? ""} />
          ) : (
            runs.map((run, i) =>
              run.markdown === "" ? (
                <p key={i} className="kr-page-skip">
                  {count(run.blocks, "part")} not changed
                </p>
              ) : run.kind === "del" ? (
                <del key={i} className="kr-page-del">
                  <ReadableText markdown={run.markdown} />
                </del>
              ) : run.kind === "add" ? (
                <ins key={i} className="kr-page-add">
                  <ReadableText markdown={run.markdown} />
                </ins>
              ) : (
                <div key={i} className="kr-page-same">
                  <ReadableText markdown={run.markdown} />
                </div>
              ),
            )
          )}
        </div>
      )}
      {!only && (
        <div className="flex items-center gap-2 px-2 pb-1.5">
          <button type="button" className={QUIET} aria-pressed={byLine} onClick={() => setByLine(!byLine)}>
            Line by line
          </button>
          {byLine && <DiffStats lines={lines} />}
        </div>
      )}
    </div>
  );
}
