import type { PartItem } from "@kasten-slides/wasm";
import { type JSX, useMemo, useState } from "react";

import { boxOf } from "../../theme/box.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { blockSteps, insertBlock } from "../ideas/apply.ts";
import { BLOCKS, type BlockKind, blockSpec } from "../ideas/blocks.ts";
import { CodeArea } from "../panels/format/composites/CodeArea.tsx";
import { ListEditor } from "../panels/format/composites/ListEditor.tsx";
import { TextField } from "../panels/format/controls.tsx";
import type { EditorSession } from "../session/session.ts";
import { MakeWindow, Part } from "./MakeWindow.tsx";
import { PartPicture } from "./part-pictures.tsx";
import { PART_WORDS } from "./part-words.ts";
import { Preview } from "./Preview.tsx";
import { tryOn, useScratch } from "./scratch.ts";
import { Tiles } from "./Tiles.tsx";

const madeOf = (output: unknown): string | undefined => (output as { id?: string } | undefined)?.id;

/** A ready-made part: which one, and its words. */
export function MakeBlock({ session, block, onClose }: { session: EditorSession; block: BlockKind; onClose(): void }): JSX.Element | null {
  const [kind, setKind] = useState(block);
  /** What was written for each of them: going to another one and back loses nothing. */
  const [written, setWritten] = useState<Partial<Record<BlockKind, readonly PartItem[]>>>({});
  const engine = useScratch(session);
  const imageUrl = useImageUrl(session);
  const words = PART_WORDS[kind];
  const items = written[kind] ?? words.starter;
  const tried = useMemo(() => (engine ? tryOn(engine, blockSteps(session, kind, items), madeOf) : null), [engine, session, kind, items]);
  if (!tried) return null;

  const set = (next: readonly PartItem[]): void => setWritten({ ...written, [kind]: next });
  const edit = (index: number, change: Partial<PartItem>): void => set(items.map((item, i) => (i === index ? { ...item, ...change } : item)));
  const box = tried.fault === undefined ? boxOf(tried.deck.theme, session.slide.layout, tried.element) : null;

  const fields = (item: PartItem, i: number): JSX.Element => {
    const name = words.most === 1 ? "" : ` of ${words.entry.toLowerCase()} ${i + 1}`;
    return (
      <>
        <TextField label={`${words.title}${name}`} value={item.title} placeholder={words.title} onCommit={(title) => edit(i, { title })} />
        {words.text === undefined ? null : words.points ? (
          <CodeArea label={`${words.text}${name}`} value={item.text ?? ""} code={false} rows={3} placeholder={words.text} onCommit={(text) => edit(i, { text })} />
        ) : (
          <TextField label={`${words.text}${name}`} value={item.text ?? ""} placeholder={words.text} onCommit={(text) => edit(i, { text })} />
        )}
      </>
    );
  };

  return (
    <MakeWindow
      title="Insert a ready-made part"
      choices={<Tiles label="Part" value={kind} first tiles={BLOCKS.map((spec) => ({ id: spec.kind, label: spec.label, picture: <PartPicture kind={spec.kind} /> }))} onPick={(id) => setKind(id)} />}
      preview={tried.fault === undefined && box ? <Preview deck={tried.deck} slide={{ ...session.slide, elements: [tried.element] }} box={box} label={`The part “${blockSpec(kind).label}” as it will look on the slide`} imageUrl={imageUrl} /> : <p className="ks-mk-view ks-mk-says">{tried.fault}</p>}
      blocked={tried.fault !== undefined}
      onInsert={() => {
        onClose();
        insertBlock(session, kind, items);
      }}
      onClose={onClose}
    >
      <Part title="Words">
        {words.fixed ? (
          <div className="ks-cs-list">
            {items.map((item, i) => (
              <div key={i} className="ks-cs-item ks-cs-body">
                {fields(item, i)}
              </div>
            ))}
          </div>
        ) : (
          <ListEditor
            label="Entries"
            items={items}
            rowName={(i) => `${words.entry} ${i + 1}`}
            row={fields}
            addLabel={`Add ${words.entry.toLowerCase()}`}
            least={1}
            most={words.most}
            onAdd={() => set([...items, { title: "", ...(words.text === undefined ? {} : { text: "" }) }])}
            onRemove={(i) => set(items.filter((_, at) => at !== i))}
            onMove={(from, to) => {
              const next = [...items];
              const [moved] = next.splice(from, 1);
              if (moved) next.splice(to, 0, moved);
              set(next);
            }}
          />
        )}
      </Part>
    </MakeWindow>
  );
}
