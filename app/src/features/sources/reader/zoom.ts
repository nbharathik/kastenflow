// The steps of the reader's zoom.

import { LEAST_ZOOM, MOST_ZOOM } from "./use-pages";

const STEPS = [LEAST_ZOOM, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, MOST_ZOOM];

/** The next step up or down from `scale`; the last one stays. */
export function zoomStep(scale: number, by: 1 | -1): number {
  const next = by > 0 ? STEPS.find((step) => step > scale + 0.005) : STEPS.findLast((step) => step < scale - 0.005);
  return next ?? (by > 0 ? MOST_ZOOM : LEAST_ZOOM);
}
