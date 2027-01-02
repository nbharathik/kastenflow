import { type JSX, useMemo, useRef, useState } from "react";

import { boxOf } from "../../theme/box.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { addMermaid, selectedChart, updateMermaid } from "../media/mermaid.ts";
import { CodeArea } from "../panels/format/composites/CodeArea.tsx";
import type { EditorSession } from "../session/session.ts";
import { MakeWindow, Part } from "./MakeWindow.tsx";
import { DIAGRAMS, type DiagramKind, DiagramPicture } from "./diagrams.tsx";
import { Preview } from "./Preview.tsx";
import { type Tried, tryOn, useScratch } from "./scratch.ts";
import { Tiles } from "./Tiles.tsx";

const KINDS = Object.keys(DIAGRAMS) as DiagramKind[];

/** A diagram written as Mermaid text and drawn as shapes: one to start from, then its text. With `edit` it is the selected diagram's own. */
export function MakeMermaid({ session, edit = false, onClose }: { session: EditorSession; edit?: boolean | undefined; onClose(): void }): JSX.Element | null {
  const [chart] = useState(() => (edit ? selectedChart(session) : null));
  const [kind, setKind] = useState<DiagramKind>("process");
  /** What was written for each start: going to another one and back loses nothing. */
  const [written, setWritten] = useState<Partial<Record<DiagramKind, string>>>(chart ? { process: chart.source } : {});
  const engine = useScratch(session);
  const imageUrl = useImageUrl(session);
  const source = written[kind] ?? DIAGRAMS[kind].source;
  const tried = useMemo((): Tried | null => {
    if (!engine) return null;
    const slide = session.slide.id;
    return chart ? tryOn(engine, [["update_mermaid", { slide, id: chart.id, source }]], () => chart.id) : tryOn(engine, [["add_mermaid", { slide, source }]], (output) => (output as { group?: string } | undefined)?.group);
  }, [engine, session, chart, source]);
  // While a line is half written the preview keeps the last that could be drawn.
  const last = useRef<Extract<Tried, { deck: unknown }> | null>(null);
  if (!tried) return null;
  if (tried.fault === undefined) last.current = tried;
  const drawn = last.current;
  const box = drawn && boxOf(drawn.deck.theme, session.slide.layout, drawn.element);

  return (
    <MakeWindow
      title={chart ? "Edit the diagram" : "Insert a diagram"}
      label={chart ? "Update" : "Insert"}
      choices={chart ? null : <Tiles label="Diagram to start from" value={kind} first tiles={KINDS.map((id) => ({ id, label: DIAGRAMS[id].label, picture: <DiagramPicture kind={id} /> }))} onPick={(id) => setKind(id)} />}
      preview={drawn && box ? <Preview deck={drawn.deck} slide={{ ...session.slide, elements: [drawn.element] }} box={box} label="The diagram as it will look on the slide" imageUrl={imageUrl} /> : <div className="ks-mk-view" />}
      blocked={tried.fault !== undefined}
      onInsert={() => {
        onClose();
        if (chart) updateMermaid(session, chart.id, source);
        else addMermaid(session, source);
      }}
      onClose={onClose}
    >
      <Part title="Mermaid text">
        <CodeArea label="Mermaid text" value={source} tabs={false} rows={9} primary invalid={tried.fault !== undefined} onCommit={(text) => setWritten({ ...written, [kind]: text })} />
        <p className={`ks-sp-hint${tried.fault === undefined ? "" : " is-error"}`} role="status">
          {tried.fault ?? "The boxes and arrows become ordinary shapes. The text stays with them, to be edited again."}
        </p>
      </Part>
      <Part title="How it is written">
        <dl className="ks-mk-how">
          <dt>
            <code>flowchart LR</code> <code>TD</code>
          </dt>
          <dd>Left to right, or from the top down</dd>
          <dt>
            <code>A[text]</code> <code>A(text)</code> <code>{"A{text}"}</code> <code>A((text))</code>
          </dt>
          <dd>A box, round corners, a question, a circle</dd>
          <dt>
            <code>{"A --> B"}</code> <code>A --- B</code> <code>{"A -->|word| B"}</code>
          </dt>
          <dd>An arrow, a line, an arrow with a word on it</dd>
        </dl>
      </Part>
    </MakeWindow>
  );
}
