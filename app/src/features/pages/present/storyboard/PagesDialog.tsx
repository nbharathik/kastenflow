// The first step of a talk from a project: which of its pages, and which of their sections. The sections of a page that is ticked appear at
// once, all of them ticked; nothing is made, and Next opens the storyboard over all of them.

import "./storyboard.css";

import { draftStoryboard, loadSlides } from "@kasten-slides/wasm";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import type { NoteMeta } from "../../../../lib/vault/types";
import { Button, IconButton } from "../../../../ui/Button";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Modal } from "../../../../ui/Modal";
import { Row } from "../../../../ui/Row";
import { RowGroup } from "../../../../ui/RowGroup";
import { RowList } from "../../../../ui/RowList";
import { SearchField } from "../../../../ui/SearchField";
import { EmptyState } from "../../../../ui/States";
import { useListField, useListKeys } from "../../../../ui/useListKeys";
import { titleOf } from "../../../workspace/names";
import { flushPath } from "../../../workspace/page/open-page";
import { useWorkspace } from "../../../workspace/store";
import { MANY_SLIDES, type PageDraft, draftOf, joinPages, pagesOf, sectionId } from "./pages";
import { useStoryboard } from "./state";

/** A page being read, read, or not readable. */
type Read = { draft: PageDraft } | { problem: string };

const PageRow = memo(function PageRow({ note }: { note: NoteMeta }) {
  return <Row id={note.path} title={titleOf(note)} mark={note.icon ? <IconOrEmoji icon={note.icon} /> : <Icon name={note.kind === "project" ? "project" : "page"} className="size-4" />} />;
});

/** What a section has on it, in a word or two. */
function factOf(entry: PageDraft["entries"][number]): string | undefined {
  if (entry.media) return "with a picture, table or code";
  return entry.evidence.length > 0 ? undefined : entry.point ? "words only" : "title only";
}

export function PagesDialog({ project }: { project: NoteMeta }) {
  const notes = useWorkspace((s) => s.notes);
  const client = useWorkspace((s) => s.client);
  const pages = useMemo(() => pagesOf(notes, project), [notes, project]);
  const byPath = useMemo(() => new Map(pages.map((note) => [note.path, note])), [pages]);
  const [query, setQuery] = useState("");
  /** The pages ticked, in the order of the talk. */
  const [picked, setPicked] = useState<string[]>([]);
  const [read, setRead] = useState<Readonly<Record<string, Read>>>({});
  /** The sections that are not ticked. */
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const asked = useRef(new Set<string>());
  const close = () => useStoryboard.getState().hide();

  // A page is read when it is first ticked.
  useEffect(() => {
    if (!client) return;
    for (const path of picked) {
      const note = byPath.get(path);
      if (!note || asked.current.has(path)) continue;
      asked.current.add(path);
      void (async () => {
        await Promise.all([loadSlides(), flushPath(path)]);
        const { text } = await client.read(path);
        return draftOf(note, draftStoryboard({ page: path, ...(note.id ? { id: note.id } : {}), title: titleOf(note), markdown: text }));
      })().then(
        (draft) => setRead((now) => ({ ...now, [path]: { draft } })),
        (error: unknown) => setRead((now) => ({ ...now, [path]: { problem: error instanceof Error ? error.message : String(error) } })),
      );
    }
  }, [client, picked, byPath]);

  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pages.filter((note) => words.every((word) => titleOf(note).toLowerCase().includes(word)));
  }, [pages, query]);
  const rows = useMemo(() => found.map((note) => note.path), [found]);
  // What is ticked stays so while a search hides it.
  const shownPicked = useMemo(() => picked.filter((path) => rows.includes(path)), [picked, rows]);
  const pick = (ids: readonly string[]) => {
    const now = new Set([...picked.filter((path) => !rows.includes(path)), ...ids]);
    // A page that is added takes its place among the others as the project has them; one that was moved keeps its own.
    const order = pages.map((note) => note.path);
    const next = picked.filter((path) => now.has(path));
    for (const path of order.filter((one) => now.has(one) && !next.includes(one))) {
      const after = next.findIndex((other) => order.indexOf(other) > order.indexOf(path));
      next.splice(after < 0 ? next.length : after, 0, path);
    }
    setPicked(next);
  };
  const tick = (id: string) => pick(shownPicked.includes(id) ? shownPicked.filter((path) => path !== id) : [...shownPicked, id]);
  const keys = useListKeys({ rows, pickable: true, picked: shownPicked, onPicked: pick, onOpen: tick, textOf: (id) => titleOf(byPath.get(id) as NoteMeta) });
  const field = useListField(keys, "grid");

  const drafts = useMemo(() => picked.flatMap((path) => {
    const one = read[path];
    return one && "draft" in one ? [one.draft] : [];
  }), [picked, read]);
  const groups = useMemo(() => drafts.map((page) => ({ id: page.path, items: page.entries.map((_, n) => sectionId(page.path, n)) })), [drafts]);
  const all = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const on = useMemo(() => all.filter((id) => !off.has(id)), [all, off]);
  const setOn = (ids: readonly string[]) => {
    const now = new Set(ids);
    setOff(new Set([...[...off].filter((id) => !all.includes(id)), ...all.filter((id) => !now.has(id))]));
  };
  const sections = useListKeys({ rows: groups, pickable: true, picked: on, onPicked: setOn, onOpen: (id) => setOn(on.includes(id) ? on.filter((one) => one !== id) : [...on, id]) });

  const move = (path: string, by: -1 | 1) => {
    const at = picked.indexOf(path);
    const next = picked.filter((one) => one !== path);
    next.splice(at + by, 0, path);
    setPicked(next);
  };

  const entries = useMemo(() => joinPages(drafts, off), [drafts, off]);
  const problems = picked.flatMap((path) => {
    const one = read[path];
    return one && "problem" in one ? [{ path, text: one.problem }] : [];
  });
  const waiting = picked.some((path) => !read[path]);
  const count = entries.length;

  return (
    <Modal label="Make a talk from pages" onClose={close} className="flex h-[min(720px,92vh)] w-[min(960px,96vw)] flex-col p-5">
      <h2 className="text-16 font-semibold">Make a talk from pages</h2>
      <div className="sb-choose mt-3">
        <section aria-label="Pages" className="flex min-h-0 flex-col">
          <SearchField value={query} onChange={setQuery} placeholder={`Find a page in ${titleOf(project)}`} input={{ ...field, autoFocus: true }} />
          <div className="mt-2 min-h-0 flex-1 overflow-auto">
            {rows.length === 0 ? (
              <EmptyState title={query ? "No page is called that" : "This project has no pages yet"} />
            ) : (
              <RowList label="Pages of the project" keys={keys} size="nav" still>
                {found.map((note) => (
                  <PageRow key={note.path} note={note} />
                ))}
              </RowList>
            )}
          </div>
        </section>
        <section aria-label="Sections" className="flex min-h-0 flex-col overflow-auto">
          {picked.length === 0 && <EmptyState title="Tick the pages to talk about" text="Their sections show here." />}
          {groups.length > 0 && (
            <RowList label="Sections of the pages" keys={sections} size="nav">
              {drafts.map((page) => (
                <RowGroup
                  key={page.path}
                  id={page.path}
                  name={page.title}
                  actions={
                    <>
                      <IconButton icon="chevron-up" size="sm" label={`Move up: ${page.title}`} disabled={picked[0] === page.path} onClick={() => move(page.path, -1)} />
                      <IconButton icon="chevron-down" size="sm" label={`Move down: ${page.title}`} disabled={picked.at(-1) === page.path} onClick={() => move(page.path, 1)} />
                    </>
                  }
                >
                  {page.entries.map((entry, n) => (
                    <Row key={sectionId(page.path, n)} id={sectionId(page.path, n)} title={n === 0 && entry.title === page.title ? "Before the first heading" : entry.title} facts={factOf(entry)} />
                  ))}
                  {page.entries.length === 0 && <p className="px-2 py-1.5 text-12 text-muted">Nothing to put on slides.</p>}
                </RowGroup>
              ))}
            </RowList>
          )}
          {problems.map(({ path, text }) => (
            <p key={path} role="alert" className="px-2 py-1.5 text-13 text-danger">
              “{titleOf(byPath.get(path) ?? project)}” could not be read: {text}
            </p>
          ))}
        </section>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p role="status" className="min-w-0 text-12 text-muted">
          {count === 0 ? "" : `${count === 1 ? "1 slide" : `${count} slides`}, one to open each page.${count > MANY_SLIDES ? ` A talk of more than ${MANY_SLIDES} is long: untick what can be left out.` : ""}`}
        </p>
        <div className="flex items-center gap-2">
          <Button onClick={close}>Cancel</Button>
          <Button tone="primary" disabled={count === 0 || waiting} onClick={() => useStoryboard.getState().show({ note: project, entries, pages: true })}>
            Next
          </Button>
        </div>
      </div>
    </Modal>
  );
}
