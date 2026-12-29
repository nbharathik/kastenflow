// Words that change while one looks elsewhere ("3 of 12", "4 picked"), seen
// where they stand and said once they have settled. They go through the
// window's one voice (lib/say.ts) and not a live region of their own, so that
// two of them never talk over each other. The first words are not said: they
// are found by reading.

import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";

import { say } from "../lib/say";

/** Until this long after the last change nothing is said: a count goes by quickly while one types. */
const SETTLED_MS = 500;

interface SaidProps extends HTMLAttributes<HTMLElement> {
  /** What the words are about: a newer line takes the place of the last one about the same thing. */
  about: string;
  as?: "span" | "p" | "h1";
  /** Says the first words too: for a line that only comes when there is something to say. */
  first?: boolean;
  children: ReactNode;
}

export function Said({ about, as: Tag = "span", first = false, children, ...rest }: SaidProps) {
  const el = useRef<HTMLElement | null>(null);
  const last = useRef<string | null>(first ? "" : null);
  // After every draw: the words may be of several parts, so they are read from the page.
  useEffect(() => {
    const now = el.current?.textContent ?? "";
    if (last.current === null) last.current = now;
    if (last.current === now) return;
    const timer = setTimeout(() => {
      last.current = now;
      // A view that is kept and not shown keeps quiet.
      if (el.current?.isConnected && !el.current.closest("[hidden], [inert]")) say(now, { about });
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  });
  return (
    <Tag
      ref={(one: HTMLElement | null) => {
        el.current = one;
      }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
