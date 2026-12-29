import { Fragment, type ReactNode } from "react";

import type { TextRange } from "../../../lib/vault/types";

/** `text` with the parts that were found marked. */
export function Marked({ text, ranges }: { text: string; ranges: readonly TextRange[] }): ReactNode {
  return ranges.map(([from, to], i) => (
    <Fragment key={from}>
      {text.slice(ranges[i - 1]?.[1] ?? 0, from)}
      <mark className="rounded-[3px] bg-accent/15 px-px text-inherit">{text.slice(from, to)}</mark>
      {i === ranges.length - 1 && text.slice(to)}
    </Fragment>
  )).concat(ranges.length === 0 ? [<Fragment key="all">{text}</Fragment>] : []);
}
