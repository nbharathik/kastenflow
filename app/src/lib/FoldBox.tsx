// The box of a fold: it holds the button that folds and what is folded, and
// keeps the button where it was pressed (fold.ts).

import { createElement, useRef, type HTMLAttributes, type ReactNode, type RefObject } from "react";

import { useFold } from "./fold";

interface FoldBoxProps extends HTMLAttributes<HTMLElement> {
  open: boolean;
  /** Anything else that changes how high it is: what it holds was read, say. */
  stage?: unknown;
  /** What stays where it is pressed: the button with `aria-expanded`, or the box, for a button under what it unfolds. */
  head?: "box";
  "data-flip"?: string;
  "data-agent"?: string;
  "data-item"?: string;
  as?: "div" | "li" | "section" | "article" | "tbody";
  /** The box itself, for who asks. */
  boxRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

export function FoldBox({ open, stage, head, as = "div", boxRef, children, ...rest }: FoldBoxProps) {
  const own = useRef<HTMLElement>(null);
  const box = boxRef ?? own;
  useFold(box, open, { stage, head });
  return createElement(as, { ...rest, ref: box }, children);
}
