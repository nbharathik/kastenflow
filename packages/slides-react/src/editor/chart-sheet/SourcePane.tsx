import { type JSX, useState } from "react";

import type { SlidesHost } from "../host.ts";
import { SelectField } from "../panels/format/controls.tsx";
import { MOST_SERIES } from "../panels/format/composites/chart-data.ts";
import { stopAt, walkOptions } from "../panels/format/roving.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { type FoundTable, numberColumns, tablesIn, takeFrom, tidied } from "./source.ts";
import type { ChartElement, ChartSheet } from "./state.ts";

const hasPages = (host: SlidesHost): boolean => host.pickPage !== undefined && host.readPage !== undefined;

/** Whether the host has anything a chart could take its numbers from. */
export const canTakeTables = (host: SlidesHost): boolean => hasPages(host) || host.chartTags !== undefined;

const message = (thrown: unknown): string => (thrown instanceof Error ? thrown.message : String(thrown));

interface Props {
  session: EditorSession;
  sheet: ChartSheet;
  chart: ChartElement;
  onDone(): void;
}

/** Choosing where the numbers of a chart come from: a table in a page or the pages with a tag, then its columns. */
export function SourcePane({ session, sheet, chart, onDone }: Props): JSX.Element {
  const { host } = session;
  const [found, setFound] = useState<FoundTable[] | null>(null);
  const [tags, setTags] = useState<{ tag: string; count: number }[] | null>(null);
  const [says, setSays] = useState("");

  /** Reads something of the host's; what goes wrong is said here. */
  const ask = async (read: () => Promise<void>): Promise<void> => {
    setSays("");
    try {
      await read();
    } catch (thrown) {
      setSays(message(thrown));
    }
  };

  const fromPage = (): Promise<void> =>
    ask(async () => {
      // The host's list of pages has the window until a page is chosen.
      sheet.setAway(true);
      const page = await (host.pickPage?.() ?? null)?.finally(() => sheet.setAway(false));
      if (!page) return;
      const read = await host.readPage?.(page.path);
      if (!read) return setSays(`“${page.title}” cannot be read.`);
      const tables = tablesIn(read.markdown).map((table, index): FoundTable => ({ place: { kind: "page", page: read.path, ...(read.id ? { id: read.id } : {}), title: read.title, index }, table }));
      const usable = tables.filter(({ table }) => table.columns.length > 1 && table.rows.length > 0);
      if (usable.length === 0) return setSays(`“${read.title}” has no table with names and numbers.`);
      setFound(usable);
    });

  const fromTags = (): Promise<void> =>
    ask(async () => {
      const list = (await host.chartTags?.list()) ?? [];
      if (list.length === 0) return setSays("No page has a tag yet.");
      setTags(list);
    });

  const pickTag = (tag: string): Promise<void> =>
    ask(async () => {
      const read = await host.chartTags?.read(tag);
      if (!read || read.rows.length === 0) return setSays(`No page has the tag #${tag}.`);
      if (read.columns.length < 2) return setSays(`The pages tagged #${tag} have no properties to draw.`);
      setFound([{ place: { kind: "tag", tag }, table: tidied(read) }]);
    });

  if (found) {
    return (
      <ColumnChoice
        found={found}
        onBack={() => setFound(null)}
        onTake={(table, columns) => {
          const note = takeFrom(session, chart, table, columns);
          if (note === null) return;
          sheet.say(note);
          onDone();
        }}
      />
    );
  }
  return (
    <div className="ks-chs-pane">
      {tags ? (
        <ul className="ks-chs-tags" role="listbox" aria-label="Tags" onKeyDown={(event) => walkOptions(event)}>
          {tags.map(({ tag, count }, i) => (
            <li key={tag} role="presentation">
              <button type="button" role="option" aria-selected={false} tabIndex={stopAt(i, 0)} autoFocus={i === 0} className="ks-btn ks-chs-tag" onClick={() => void pickTag(tag)}>
                <span>#{tag}</span>
                <span className="ks-chs-count">{count === 1 ? "1 page" : `${count} pages`}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {hasPages(host) ? (
            <TextButton autoFocus onClick={() => void fromPage()}>
              A table in a page…
            </TextButton>
          ) : null}
          {host.chartTags ? (
            <TextButton autoFocus={!hasPages(host)} onClick={() => void fromTags()}>
              Pages with a tag…
            </TextButton>
          ) : null}
        </>
      )}
      <p className="ks-chs-says" role="status">
        {says}
      </p>
      <div className="ks-chs-foot">
        <TextButton className="ks-chs-quiet" onClick={() => (tags ? setTags(null) : onDone())}>
          Back
        </TextButton>
      </div>
    </div>
  );
}

/** Which table, which column names the rows, and which columns are drawn. */
function ColumnChoice({ found, onBack, onTake }: { found: FoundTable[]; onBack(): void; onTake(found: FoundTable, columns: string[]): void }): JSX.Element {
  const [at, setAt] = useState(0);
  const chosen = (found[at] ?? found[0]) as FoundTable;
  const { table } = chosen;
  const [names, setNames] = useState(table.columns[0] ?? "");
  const [ticked, setTicked] = useState<readonly string[]>(() => numberColumns(table));
  const drawn = table.columns.filter((name) => name !== names && ticked.includes(name));

  const pickTable = (index: number): void => {
    const next = found[index]?.table;
    if (!next) return;
    setAt(index);
    setNames(next.columns[0] ?? "");
    setTicked(numberColumns(next));
  };

  return (
    <div className="ks-chs-pane">
      {found.length > 1 ? (
        <SelectField label="Table" value={String(at)} options={found.map((each, i) => ({ value: String(i), label: `Table ${i + 1}: ${each.table.columns.join(", ")}` }))} onPick={(value) => pickTable(Number(value))} />
      ) : null}
      <label className="ks-chs-names">
        <span>Names</span>
        <SelectField label="Column with the names" value={names} options={table.columns.map((name) => ({ value: name, label: name }))} onPick={setNames} />
      </label>
      <fieldset className="ks-chs-columns">
        <legend>Numbers</legend>
        {table.columns
          .filter((name) => name !== names)
          .map((name) => (
            <label key={name} className="ks-toggle">
              <input type="checkbox" checked={ticked.includes(name)} disabled={!ticked.includes(name) && drawn.length >= MOST_SERIES} onChange={(event) => setTicked(event.target.checked ? [...ticked, name] : ticked.filter((other) => other !== name))} />
              <span>{name}</span>
            </label>
          ))}
      </fieldset>
      <div className="ks-chs-foot">
        <TextButton className="ks-chs-quiet" onClick={onBack}>
          Back
        </TextButton>
        <TextButton primary autoFocus disabled={drawn.length === 0} onClick={() => onTake(chosen, [names, ...drawn])}>
          Use these numbers
        </TextButton>
      </div>
    </div>
  );
}
