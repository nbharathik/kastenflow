// The icons of the presenter's window. The set is the editor's; it comes after the slide and the notes are up, and its place is kept until
// then, so that nothing moves when it does.

import { type ComponentProps, type JSX, Suspense, lazy } from "react";

const Icon = lazy(async () => ({ default: (await import("../editor/ui/Icon.tsx")).Icon }));

export function PvIcon({ name, size = 18 }: ComponentProps<typeof Icon>): JSX.Element {
  return (
    <span className="ks-pv-icon" style={{ width: size, height: size }} aria-hidden="true">
      <Suspense fallback={null}>
        <Icon name={name} size={size} />
      </Suspense>
    </span>
  );
}
