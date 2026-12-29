import { memo, type CSSProperties } from "react";

import { one } from "../../model/table";
import type { PartProps } from "../host";
import { PartView } from "../PartView";
import { Title } from "./Title";

/** `60/40` as the columns of a grid. A column without a width of its own is as wide as the others are on average. */
export function columnsOf(widths: string, count: number): string {
  const given = widths
    .split(/[/|,]/)
    .map((width) => Number.parseFloat(width))
    .map((width) => (width > 0 && Number.isFinite(width) ? width : null))
    .slice(0, count);
  const known = given.filter((width) => width !== null);
  const usual = known.length ? known.reduce((sum, width) => sum + width, 0) / known.length : 1;
  return Array.from({ length: Math.max(1, count) }, (_, i) => `minmax(0, ${given[i] ?? usual}fr)`).join(" ");
}

/** Parts side by side; under one another where there is no room for that. */
export const ColumnsPart = memo(function ColumnsPart({ part }: PartProps) {
  return (
    <div className="kasten-w-columns">
      <Title text={part.title} />
      <div className="kasten-w-columns-row" style={{ "--widths": columnsOf(one(part, "widths") ?? "", part.parts.length) } as CSSProperties}>
        {part.parts.map((child, i) => (
          <div key={`${i}:${child.kind}`}>
            <PartView part={child} />
          </div>
        ))}
      </div>
    </div>
  );
});
