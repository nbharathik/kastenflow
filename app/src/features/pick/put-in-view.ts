// "Put in a view", the first action of the bar for picked pages. Its panel loads
// when it is first opened.

import { lazy, type ComponentType, type RefObject } from "react";

import type { NoteMeta } from "../../lib/vault/types";

export interface PutInViewProps {
  /** The picked pages, in the order shown. */
  rows: readonly NoteMeta[];
  /** The bar: a press inside it leaves the panel open. */
  within: RefObject<HTMLElement | null>;
  onClose(): void;
  /** They are in a view: the bar lets go of them. */
  onDone(): void;
}

export const PutInView: ComponentType<PutInViewProps> | null = lazy(() => import("./PutInView").then((m) => ({ default: m.PutInView })));
