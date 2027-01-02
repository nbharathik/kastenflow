// The scale across the top of a timeline (a band per month, small ticks under
// it), the faint lines the ticks draw down the grid, and the line for today.
// All of it is decoration for the eye: each bar says its own dates.

import { memo, useMemo } from "react";

import { DAY_WIDTH, bands, ticks, widthOf, xOf, type Scale, type Span } from "./layout";

interface ScaleProps {
  span: Span;
  scale: Scale;
  /** Today, YYYY-MM-DD; drawn only when the grid covers it. */
  today: string;
}

/** The middle of today in the grid, or null where the grid does not cover it. */
const nowOf = (today: string, span: Span, scale: Scale) => (today >= span.from && today <= span.to ? xOf(today, span.from, scale) + DAY_WIDTH[scale] / 2 : null);

/** `stays`: it stands in a page, whose scrolling it stays in sight of (ui/across.css). */
export const Header = memo(function Header({ span, scale, today, stays }: ScaleProps & { stays: boolean }) {
  const big = useMemo(() => bands(span, scale), [span, scale]);
  const small = useMemo(() => ticks(span, scale), [span, scale]);
  const now = nowOf(today, span, scale);
  return (
    <div className={`kasten-tl-head${stays ? " ui-stays" : ""}`} style={{ width: widthOf(span, scale) }} aria-hidden="true">
      <div className="kasten-tl-bands">
        {big.map((band) => (
          <span key={band.day} className="kasten-tl-band" style={{ left: band.x, width: band.width }}>
            <span className="kasten-tl-band-label">{band.label}</span>
          </span>
        ))}
      </div>
      <div className="kasten-tl-ticks">
        {small.map((tick) => (
          <span key={tick.day} className="kasten-tl-tick" data-strong={tick.strong ? "" : undefined} style={{ left: tick.x }}>
            {tick.label}
          </span>
        ))}
      </div>
      {now !== null && <i className="kasten-tl-now" style={{ left: now }} />}
    </div>
  );
});

/** Lines down the grid at the ticks, and the line for today. At the week
 * scale every day has a faint line from the stylesheet and only the
 * Mondays are drawn here, so a long timeline stays light. */
export const Lines = memo(function Lines({ span, scale, today }: ScaleProps) {
  const all = useMemo(() => ticks(span, scale), [span, scale]);
  const small = scale === "week" ? all.filter((tick) => tick.strong) : all;
  const now = nowOf(today, span, scale);
  return (
    <div className="kasten-tl-lines" data-scale={scale} aria-hidden="true" style={{ width: widthOf(span, scale) }}>
      {small.map((tick) => (
        <i key={tick.day} className="kasten-tl-line" data-strong={tick.strong ? "" : undefined} style={{ left: tick.x }} />
      ))}
      {now !== null && <i className="kasten-tl-today" data-today={today} style={{ left: now }} />}
    </div>
  );
});
