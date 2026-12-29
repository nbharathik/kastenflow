// A widget drawn from its text. The text is read, the sums are worked out, and
// every part is given what it needs. The same for a page, an answer in the
// chat and a page that is only looked at: they differ in their host.

import "./widgets.css";

import { memo, useCallback, useMemo, useRef, useState } from "react";

import { useToday } from "../../../lib/use-today";
import { isKnown, read } from "../model/read";
import { keyOf, results } from "../model/results";
import { isBox } from "../model/table";
import type { Part, PartPath, Problem, Value } from "../model/types";
import type { WidgetHost, WidgetScope } from "./host";
import { keepParts, LiveContext, same, type Live } from "./live";
import { PartView } from "./PartView";
import { useSource } from "./source";

/** How often one part may tell something new within a second. A table that works with a sum of itself would go on for ever. */
const TELLS = 20;

type Told = Value | Readonly<Record<string, Value>>;

/** Parts that hold others or are typed in stand in a frame; the rest is a plain part of the page. */
const FRAMED = new Set(["box", "columns", "tabs", "slider", "choice", "field"]);

const hasUnknown = (part: Part): boolean => !isKnown(part.kind) || part.parts.some(hasUnknown);

/** The kind of the part at `path`, to drop what another part once told from the same place. */
const kindAt = (root: Part, path: PartPath): string | undefined => path.reduce<Part | undefined>((part, i) => part?.parts[i], root)?.kind;

export const WidgetView = memo(function WidgetView({ source, host }: { source: string; host: WidgetHost }) {
  const shown = useSource(source, host);
  const { part, problems } = useMemo(() => read(shown.text), [shown.text]);
  if (!part) return <Unread source={shown.text} problems={problems} />;
  return <Drawn part={part} problems={problems} host={shown.host} />;
});

/** A block that cannot be drawn: its text as it stands, and why. */
function Unread({ source, problems }: { source: string; problems: readonly Problem[] }) {
  const why = problems.find((problem) => problem.level === "refuse") ?? problems[0];
  return (
    <div className="kasten-widget is-unread">
      <pre className="kasten-w-raw">{source}</pre>
      <p className="kasten-w-problem is-shown">{why?.text ?? "This widget cannot be drawn"}</p>
    </div>
  );
}

function Drawn({ part, problems, host }: { part: Part; problems: readonly Problem[]; host: WidgetHost }) {
  const last = useRef<Part | null>(null);
  const root = useMemo(() => (last.current = keepParts(last.current, part)), [part]);
  const today = useToday();
  const [told, setTold] = useState<ReadonlyMap<string, { path: PartPath; kind: string | undefined; value: Told }>>(new Map());

  const tells = useRef(new Map<string, { since: number; count: number }>());
  const tell = useCallback<WidgetScope["tell"]>((path, value) => {
    const key = keyOf(path);
    const now = performance.now();
    const lately = tells.current.get(key);
    const count = lately && now - lately.since < 1000 ? lately.count + 1 : 1;
    if (count > TELLS) return;
    tells.current.set(key, { since: count === 1 ? now : lately!.since, count });
    const kind = last.current ? kindAt(last.current, path) : undefined;
    setTold((before) => {
      const was = before.get(keyOf(path));
      if (was && was.kind === kind && same(was.value, value)) return before;
      return new Map(before).set(keyOf(path), { path, kind, value });
    });
  }, []);

  const worked = useMemo(() => {
    const values = new Map([...told].filter(([, { path, kind }]) => kindAt(root, path) === kind).map(([key, { value }]) => [key, value] as const));
    return results(root, values, today);
  }, [root, told, today]);

  const live = useMemo<Live>(
    () => ({ host, root, valueOf: (name) => worked.byName(name), resultOf: (path) => worked.byPath.get(keyOf(path)), env: worked.env, tell }),
    [host, root, worked, tell],
  );
  const notes = problems.filter((problem) => problem.level === "note");
  return (
    <div className={`kasten-widget${FRAMED.has(root.kind) ? " is-framed" : ""}`} data-kind={root.kind} {...(isBox(root.kind) && { role: "group", "aria-label": root.title || "Widget" })}>
      <LiveContext.Provider value={live}>
        <PartView part={root} />
      </LiveContext.Provider>
      {notes.length > 0 && (
        <p className={`kasten-w-problem${hasUnknown(root) ? " is-shown" : ""}`} title={notes.map((note) => note.text).join("\n")}>
          {notes[0]!.text}
          {notes.length > 1 && ` (and ${notes.length - 1} more)`}
        </p>
      )}
    </div>
  );
}
