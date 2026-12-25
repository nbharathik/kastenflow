// Keeps an error inside the part it happened in. When something throws while it is drawn, React takes away everything up to the nearest
// boundary, and without one that is the whole window: in a talk, an empty screen in front of people and no key that does anything. Here
// only the part goes, and what stands in its place says so.

import type { Deck } from "@kasten-slides/wasm";
import { Component, type JSX, type ReactNode, Suspense, useEffect } from "react";

export interface BoundaryProps {
  /** What stands in place of what could not be drawn. `again` has it drawn afresh. */
  fallback(error: unknown, again: () => void): ReactNode;
  /** What it is drawn from. When one of these changes it is drawn afresh too: the talk has moved on, or the slide was edited. */
  on?: readonly unknown[];
  children?: ReactNode;
}

interface BoundaryState {
  failed: { error: unknown } | null;
  on: readonly unknown[];
}

const NOTHING: readonly unknown[] = [];

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

// eslint-disable-next-line no-restricted-syntax -- React catches what throws while drawing in a class only; this is the one the package has.
export class Boundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { failed: null, on: this.props.on ?? NOTHING };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { failed: { error } };
  }

  static getDerivedStateFromProps({ on = NOTHING }: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    return same(on, state.on) ? null : { failed: null, on };
  }

  private readonly again = (): void => this.setState({ failed: null });

  override render(): ReactNode {
    const { failed } = this.state;
    return failed ? this.props.fallback(failed.error, this.again) : this.props.children;
  }
}

/** What stands where a slide could not be drawn: a page of the deck's size that says so, scaled with the slides round it. */
function BrokenSlide({ size }: { size: Deck["size"] }): JSX.Element {
  return (
    <div className="ks-show-slide" style={{ width: size.w, height: size.h, display: "grid", placeItems: "center", background: "#fff", color: "#5f6368", font: `${Math.round(size.w / 40)}px/1.4 system-ui, sans-serif` }}>
      This slide could not be drawn.
    </div>
  );
}

/** Says that a slide could not be drawn, once it stands there. */
function Told({ onBroken }: { onBroken: () => void }): null {
  useEffect(onBroken, [onBroken]);
  return null;
}

/** One slide, wherever it is shown: a slide that throws is a page that says so, and the ones before and after it are as they were. */
export function SlideBoundary({ size, on, instead, onBroken, children }: { size: Deck["size"]; on: readonly unknown[]; /** What stands there in place of the page that says so. */ instead?: ReactNode; onBroken?: () => void; children: ReactNode }): JSX.Element {
  return (
    <Boundary
      on={on}
      fallback={() => (
        <>
          {instead ? <Boundary fallback={() => <BrokenSlide size={size} />}>{instead}</Boundary> : <BrokenSlide size={size} />}
          {onBroken ? <Told onBroken={onBroken} /> : null}
        </>
      )}
    >
      {children}
    </Boundary>
  );
}

/** A part of a view that is fetched after the rest of it. Nothing stands in its place until it is there, or while it cannot be drawn. */
export function LaterPart({ on, children }: { on: readonly unknown[]; children: ReactNode }): JSX.Element {
  return (
    <Boundary on={on} fallback={() => null}>
      <Suspense fallback={null}>{children}</Suspense>
    </Boundary>
  );
}
