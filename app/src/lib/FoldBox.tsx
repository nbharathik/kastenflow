// The box of a fold: it holds the button that folds and what is folded, and
// lets what is under it slide when it opens or shuts (fold-glide.ts). Mark
// what comes and goes `data-fold-body`.

import { createElement, useRef, type HTMLAttributes, type ReactNode, type RefObject } from "react";

import { useFoldGlide } from "./fold-glide";

interface FoldBoxProps extends HTMLAttributes<HTMLElement> {
  open: boolean;
  /** Anything else that changes how high it is: what it holds was read, say. */
  stage?: unknown;
  /** What stays where it is pressed: the button with `aria-expanded`, or the box, for a button under what it unfolds. */
  head?: "box";
  "data-flip"?: string;
  "data-agent"?: string;
  "data-item"?: string;
  /** For whoever has to find something in the box. */
  outer?: RefObject<HTMLElement | null>;
  as?: "div" | "li" | "section" | "article" | "tbody";
  children: ReactNode;
}

export function FoldBox({ open, stage, head, as = "div", outer, children, ...rest }: FoldBoxProps) {
  const own = useRef<HTMLElement>(null);
  const box = outer ?? own;
  useFoldGlide(box, open, { stage, head });
  return createElement(as, { ...rest, ref: box }, children);
}
