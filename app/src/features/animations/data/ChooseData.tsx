// "Choose data": what an input of an animation is given. A table of a page, a CSV file, the rows of a tag, a picture, or what is typed
// here. Only what is chosen is read into the animation, on this computer.

import "./inputs.css";

import type { AnimationInput } from "@kasten-slides/animation/file";
import { useEffect, useId, useLayoutEffect, useMemo, useState } from "react";

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import type { IconName } from "../../../ui/icons";
import { Modal } from "../../../ui/Modal";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { SearchField } from "../../../ui/SearchField";
import { type Choice, Segmented } from "../../../ui/Segmented";
import { useListField, useListKeys } from "../../../ui/useListKeys";
import { Wait } from "../../../ui/Wait";
import { said } from "../../../lib/said";
import { iconOf, titleOf } from "../../workspace/names";
import { byModified, matchTitles } from "../../workspace/overlays/match";
import { useWorkspace } from "../../workspace/store";
import { type PageTable } from "./page-tables";
import { pageTables, tableCsv, tableSource, tagCsv, tagsWithRows } from "./sources";

/** What was chosen: the new parts of the input, words that name it, and what was left out of a long table. */
export interface Chosen {
  input: Pick<AnimationInput, "kind"> & Pick<Partial<AnimationInput>, "value" | "asset" | "from">;
  label: string;
  cut: string | null;
}

type Where = "page" | "file" | "tag" | "picture" | "typed";
const WHERE: Record<Where, Choice<Where>> = {
  page: { value: "page", label: "Table" },
  file: { value: "file", label: "CSV file" },
  tag: { value: "tag", label: "Tag" },
  picture: { value: "picture", label: "Picture" },
  typed: { value: "typed", label: "Type it" },
};
/** What each kind of input can be given; any of it where the kind is still open. */
const CHOICES: Record<AnimationInput["kind"] | "any", Where[]> = {
  table: ["page", "file", "tag", "typed"],
  picture: ["picture"],
  text: ["typed"],
  number: ["typed"],
  any: ["page", "file", "tag", "picture", "typed"],
};

interface Entry {
  id: string;
  title: string;
  icon: IconName;
  /** An emoji of its own, in place of the icon. */
  emoji?: string;
  fact?: string;
  detail?: string;
}

/** The most rows listed at once: a vault of thousands is searched, not scrolled. */
const MOST = 60;
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const rowsIn = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`;

/** What `load` answers: null while it waits, or the sentence it failed with. Read again when `key` changes. */
function useLoaded<T>(key: string, load: () => Promise<T>): T | string | null {
  const [got, setGot] = useState<{ key: string; value: T | string } | null>(null);
  const [read] = useState(() => ({ load }));
  useEffect(() => {
    read.load = load;
  });
  useEffect(() => {
    let gone = false;
    read.load().then(
      (value) => !gone && setGot({ key, value }),
      (err: unknown) => !gone && setGot({ key, value: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      gone = true;
    };
  }, [key, read]);
  return got?.key === key ? got.value : null;
}

/** A search over a list: the arrows move in it while the letters go into the field, and Enter takes the row. */
function Pick({ label, entries, search, empty, onPick }: { label: string; entries: readonly Entry[] | string | null; search?: (query: string) => readonly Entry[]; empty: string; onPick(id: string): void }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    if (typeof entries === "string" || !entries) return [];
    const words = query.trim().toLowerCase();
    if (words && search) return search(words);
    return (words ? entries.filter((e) => `${e.title} ${e.detail ?? ""}`.toLowerCase().includes(words)) : entries).slice(0, MOST);
  }, [entries, query, search]);
  const ids = useMemo(() => shown.map((entry) => entry.id), [shown]);
  const keys = useListKeys({ rows: ids, onOpen: onPick });
  const field = useListField(keys);
  // Enter takes the first one until the arrows say another.
  useLayoutEffect(() => {
    if (ids[0] !== undefined) keys.goTo(ids[0], false);
  }, [keys, ids]);
  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder={label} input={{ ...field, autoFocus: true }} />
      {entries === null && <Wait label="Looking" />}
      {typeof entries === "string" && <p role="alert">{entries}</p>}
      {Array.isArray(entries) && shown.length === 0 && <p role="status">{query.trim() ? "Nothing matches" : empty}</p>}
      <RowList label={label} keys={keys} as="listbox" still>
        {shown.map(({ id, title, icon, emoji, fact, detail }) => (
          <Row key={id} id={id} title={title} mark={emoji ? <IconOrEmoji icon={emoji} /> : <Icon name={icon} className="size-4" />} facts={fact} detail={detail} />
        ))}
      </RowList>
    </>
  );
}

const pageEntry = (note: NoteMeta): Entry => ({ id: note.path, title: titleOf(note), icon: "page", emoji: iconOf(note), fact: note.project ?? undefined });

/** The page in front, when it is one: its tables are offered first. */
function pageInFront(): NoteMeta | null {
  const { notes, place } = useWorkspace.getState();
  return notes.find((note) => note.path === place.path) ?? null;
}

function FromPage({ client, onChoose }: { client: VaultClient; onChoose(chosen: Chosen): void }) {
  const notes = useWorkspace((s) => s.notes);
  const [page, setPage] = useState(pageInFront);
  const pages = useMemo(() => byModified(notes.filter((note) => note.kind !== "template")).slice(0, MOST).map(pageEntry), [notes]);
  const search = useMemo(() => (query: string) => matchTitles(notes, query, MOST).map(pageEntry), [notes]);
  if (!page) return <Pick key="pages" label="Find a page" entries={pages} search={search} empty="No pages yet" onPick={(path) => setPage(notes.find((note) => note.path === path) ?? null)} />;
  return <TablesOf key={page.path} client={client} page={page} onOther={() => setPage(null)} onChoose={onChoose} />;
}

function TablesOf({ client, page, onOther, onChoose }: { client: VaultClient; page: NoteMeta; onOther(): void; onChoose(chosen: Chosen): void }) {
  const tables = useLoaded<PageTable[]>(page.path, () => pageTables(client, page.path));
  const title = titleOf(page);
  const entries = useMemo(
    () =>
      Array.isArray(tables)
        ? tables.map((table): Entry => ({ id: String(table.index), title: table.heading ?? `Table ${table.index + 1}`, icon: "table", fact: rowsIn(table.rows.length), detail: table.header.filter(Boolean).join(", ") || "No column names" }))
        : tables,
    [tables],
  );
  const pick = (id: string) => {
    const table = Array.isArray(tables) && tables[Number(id)];
    if (!table) return;
    const { value, cut } = tableCsv(table);
    onChoose({ input: { kind: "table", value, from: tableSource(page, table) }, label: table.heading ?? title, cut });
  };
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-ink">{title}</span>
        <Button size="sm" tone="quiet" onClick={onOther}>
          Another page
        </Button>
      </div>
      <Pick label="Find a table" entries={entries} empty="This page has no table" onPick={pick} />
    </>
  );
}

function FromFile({ client, onChoose }: { client: VaultClient; onChoose(chosen: Chosen): void }) {
  const files = useLoaded("files", () => client.assetTables());
  const entries = useMemo(() => (Array.isArray(files) ? files.map(({ path }): Entry => ({ id: path, title: nameOf(path), icon: "table" })) : files), [files]);
  return <Pick label="Find a CSV file" entries={entries as Entry[] | string | null} empty="No CSV files yet. One you drop into a page is kept and shows here." onPick={(asset) => onChoose({ input: { kind: "table", asset }, label: nameOf(asset).replace(/\.\w+$/, ""), cut: null })} />;
}

function FromPictures({ client, onChoose }: { client: VaultClient; onChoose(chosen: Chosen): void }) {
  const pictures = useLoaded("pictures", () => client.assets());
  const entries = useMemo(
    // An animation in an animation would show its still and nothing else; it is left out.
    () => (Array.isArray(pictures) ? pictures.filter(({ path }) => !/\.animation\.svg$/i.test(path)).map(({ path, name, caption }): Entry => ({ id: path, title: name, icon: "image", ...(caption && { detail: caption }) })) : pictures),
    [pictures],
  );
  return <Pick label="Find a picture" entries={entries as Entry[] | string | null} empty="No pictures yet" onPick={(asset) => onChoose({ input: { kind: "picture", asset }, label: nameOf(asset).replace(/\.\w+$/, ""), cut: null })} />;
}

function FromTag({ client, onChoose }: { client: VaultClient; onChoose(chosen: Chosen): void }) {
  const notes = useWorkspace((s) => s.notes);
  const [reading, setReading] = useState(false);
  const tags = useLoaded("tags", () => tagsWithRows(client, notes));
  const entries = useMemo(() => (Array.isArray(tags) ? tags.map(({ tag, count }): Entry => ({ id: tag, title: tag, icon: "tag", fact: rowsIn(count) })) : tags), [tags]);
  const pick = (tag: string) => {
    if (reading) return;
    setReading(true);
    tagCsv(client, tag)
      .then((csv) => csv && onChoose({ input: { kind: "table", value: csv.value, from: { kind: "tag", tag } }, label: tag, cut: csv.cut }))
      .catch(said(`Could not read #${tag}`))
      .finally(() => setReading(false));
  };
  return <Pick label="Find a tag" entries={entries as Entry[] | string | null} empty="No page has a tag yet" onPick={pick} />;
}

type TypedKind = "table" | "text" | "number";
const EXAMPLES: Record<TypedKind, string> = { table: "month,sum\nJanuary,12\nFebruary,18", text: "Words", number: "12" };

/** Whether what was typed for a number is one. An empty field is none. */
export const isNumber = (text: string): boolean => text.trim() !== "" && Number.isFinite(Number(text));

function Typed({ kind: given, value, onChoose }: { kind: TypedKind | null; value: string; onChoose(chosen: Chosen): void }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState<TypedKind>(given ?? "table");
  const wrong = open === "number" && text.trim() !== "" && !isNumber(text);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() && !wrong) onChoose({ input: { kind: open, value: open === "number" ? text.trim() : text }, label: "", cut: null });
      }}
    >
      {!given && (
        <Segmented<TypedKind>
          label="What it is"
          radio
          value={open}
          onChange={setOpen}
          choices={[
            { value: "table", label: "Table" },
            { value: "text", label: "Words" },
            { value: "number", label: "Number" },
          ]}
        />
      )}
      <textarea autoFocus className="ui-field" aria-label={open === "table" ? "The table, a line for each row" : open === "text" ? "The words" : "The number"} aria-invalid={wrong || undefined} spellCheck={open === "text"} placeholder={EXAMPLES[open]} value={text} onChange={(event) => setText(event.target.value)} />
      {wrong && <p role="alert">Write a number, such as 2.5</p>}
      <div className="ui-dialog-foot">
        <Button type="submit" tone="primary" disabled={!text.trim() || wrong}>
          Use it
        </Button>
      </div>
    </form>
  );
}

interface ChooseDataProps {
  client: VaultClient;
  /** What the data is for, in the dialog's title; nothing for a new input. */
  name: string | null;
  /** What it has to be; null where anything will do. */
  kind: AnimationInput["kind"] | null;
  /** The value it has, to change it by typing. */
  value?: string;
  onChoose(chosen: Chosen): void;
  onClose(): void;
}

export function ChooseData({ client, name, kind, value = "", onChoose, onClose }: ChooseDataProps) {
  const heading = useId();
  const choices = CHOICES[kind ?? "any"];
  const [where, setWhere] = useState<Where>(choices[0]!);
  return (
    <Modal labelledBy={heading} onClose={onClose} className="ui-dialog kasten-animation-data">
      <h2 id={heading} className="ui-dialog-title">
        {name ? `Data for ${name}` : "Add data"}
      </h2>
      <div className="ui-dialog-body kasten-animation-data-body">
        {choices.length > 1 && <Segmented<Where> label="Where it comes from" value={where} onChange={setWhere} choices={choices.map((choice) => WHERE[choice])} className="self-start" />}
        {where === "page" && <FromPage client={client} onChoose={onChoose} />}
        {where === "file" && <FromFile client={client} onChoose={onChoose} />}
        {where === "tag" && <FromTag client={client} onChoose={onChoose} />}
        {where === "picture" && <FromPictures client={client} onChoose={onChoose} />}
        {where === "typed" && <Typed kind={kind === "picture" ? null : kind} value={value} onChoose={onChoose} />}
      </div>
    </Modal>
  );
}
