import { type JSX, type ReactNode, useEffect, useId, useRef } from "react";

import type { EditorSession } from "../session/session.ts";
import type { Look } from "./draft.ts";
import { trierOf } from "./trier.ts";

/**
 * Put in a menu row, makes the whole row try a look. A menu draws its own rows, so this listens to the row it finds itself in. All rows
 * of a menu share the wait: going down it changes the slide row by row.
 */
export function TryRow({ session, make, children }: { session: EditorSession; make(): Look | null; children: ReactNode }): JSX.Element {
  const inside = useRef<HTMLSpanElement>(null);
  const owner = useId();
  const latest = useRef(make);
  latest.current = make;
  useEffect(() => {
    const row = inside.current?.closest("button");
    if (!row) return;
    const trier = trierOf(session);
    const release = trier.hold(owner);
    const look = () => latest.current();
    const enter = (event: PointerEvent) => event.pointerType !== "touch" && trier.point(owner, look, event);
    const leave = () => trier.leave(owner);
    // Only the keys focus a row without a press.
    const focus = () => row.matches(":active") || trier.walk(() => trier.reach(owner, look));
    const blur = () => trier.leave(owner);
    row.addEventListener("pointerenter", enter);
    row.addEventListener("pointerleave", leave);
    row.addEventListener("focus", focus);
    row.addEventListener("blur", blur);
    return () => {
      row.removeEventListener("pointerenter", enter);
      row.removeEventListener("pointerleave", leave);
      row.removeEventListener("focus", focus);
      row.removeEventListener("blur", blur);
      release();
    };
  }, [session, owner]);
  return <span ref={inside}>{children}</span>;
}
