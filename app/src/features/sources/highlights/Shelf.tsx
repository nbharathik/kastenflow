// The PDFs, above the highlights: each with its title, how long it is, how
// much of it is highlighted and when it was last read, the one read last
// first. A click reads on where it was left; the menu has the rest.

import { memo, useEffect, useMemo, useRef, useState } from "react";

import { relativeTime } from "../../../lib/dates";
import type { SourceInfo } from "../../../lib/vault/types";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { useRowState } from "../../../ui/Row";
import { RowList, useRowList } from "../../../ui/RowList";
import { useListKeys } from "../../../ui/useListKeys";
import { usePeek } from "../../peek/store";
import { howFrom, useWorkspace } from "../../workspace/store";
import { insist, undoMany } from "../../workspace/undo-many";
import { recentPlaces } from "../reader/reading-place";
import { useSources } from "../store";
import { count } from "./cover";
import { pdfMenuItems, renamePdf } from "./PdfMenu";

import "./shelf.css";

interface BookProps {
  source: SourceInfo;
  page?: number;
  pages?: number;
  at?: number;
  /** The filters leave none of its highlights. */
  quiet: boolean;
  onMore(path: string, button: HTMLElement): void;
}

const Book = memo(function Book({ source, page = 0, pages = 0, at, quiet, onMore }: BookProps) {
  const { path, title, highlights, problem } = source;
  const keys = useRowList()!.keys;
  const { current } = useRowState(path);
  const facts = [pages > 0 ? count(pages, "page") : "", problem ? "Highlights cannot be read" : highlights > 0 ? count(highlights, "highlight") : ""].filter(Boolean).join(" · ");
  return (
    <div id={keys.domId(path)} data-row={path} data-current={current ? "" : undefined} role="row" className={`kasten-hls-book${quiet ? " is-quiet" : ""}`}>
      <span role="gridcell" className="kasten-hls-book-main" title={title}>
        <Icon name="book" className="size-4" />
        <span className="kasten-hls-book-title">{title}</span>
        <span className="kasten-hls-book-facts">{facts}</span>
        <span className="kasten-hls-book-facts">{at ? `${page > 1 ? `Page ${page}, ` : "Read "}${relativeTime(at)}` : "Not read yet"}</span>
      </span>
      <span role="gridcell" className="kasten-hls-book-more">
        <IconButton icon="more" size="sm" label={`More for ${title}`} title="More" aria-haspopup="menu" tabIndex={current ? 0 : -1} onClick={(event) => onMore(path, event.currentTarget)} />
      </span>
    </div>
  );
});

/** Puts one PDF in the trash, or several with one notice. */
async function trashPdfs(paths: readonly string[]): Promise<void> {
  const { trash } = useSources.getState();
  if (paths.length === 1) return void (await trash(paths[0]!));
  const backs: { path: string; run: Parameters<typeof insist>[0] }[] = [];
  for (const path of paths) {
    const done = await trash(path, (text, how) => {
      if (typeof how === "object" && "label" in how && how.label === "Undo") backs.push({ path, run: async (say) => how.run(say) });
      else useWorkspace.getState().toast(text, "failed");
    });
    if (!done) break;
  }
  if (backs.length === 0) return;
  useWorkspace.getState().toast(`Moved ${count(backs.length, "PDF")} to the trash`, {
    label: "Undo",
    run: undoMany(backs, { name: ({ path }) => path.slice(path.lastIndexOf("/") + 1), back: ({ run }) => insist(run), did: "restored", gone: "was already back" }),
  });
}

interface Props {
  sources: readonly SourceInfo[];
  /** The PDFs that have highlights the filters leave; null while none is on. */
  matching: ReadonlySet<string> | null;
}

export function Shelf({ sources, matching }: Props) {
  const [menu, setMenu] = useState<{ path: string; x: number; y: number; from: HTMLElement | null } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  // Read as the view opens: a PDF read meanwhile moves to the front the next time.
  const [read, setRead] = useState(() => new Map(recentPlaces().map((p) => [p.path, p])));
  useEffect(() => {
    setRead(new Map(recentPlaces().map((p) => [p.path, p])));
  }, [sources]);
  const shown = useMemo(() => [...sources].sort((a, b) => (read.get(b.path)?.at ?? 0) - (read.get(a.path)?.at ?? 0) || a.title.localeCompare(b.title)), [sources, read]);
  const rows = useMemo(() => shown.map((s) => s.path), [shown]);
  const place = (path: string) => ({ view: "highlights" as const, path });
  const peek = usePeek((s) => (s.peek && rows.includes(s.peek.path) ? s.peek.path : null));
  const keys = useListKeys({
    rows,
    layout: "gallery",
    // One line that scrolls sideways.
    columns: Math.max(1, rows.length),
    peek,
    onOpen: (path, event) => useWorkspace.getState().go(place(path), howFrom(event)),
    onPeek: (path) => (path ? useWorkspace.getState().go(place(path), "peek-side") : usePeek.getState().close()),
    onMenu: (path, { x, y }) => setMenu({ path, x, y, from: null }),
    actions: { trash: (paths) => void trashPdfs(paths) },
    textOf: (path) => sources.find((s) => s.path === path)?.title ?? "",
  });
  const [more] = useState(() => (path: string, button: HTMLElement) => {
    const at = button.getBoundingClientRect();
    anchor.current = button;
    setMenu((now) => (now?.path === path && now.from === button ? null : { path, x: at.left, y: at.bottom + 4, from: button }));
  });
  const about = menu && sources.find((s) => s.path === menu.path);
  return (
    <section aria-label="PDFs" className="kasten-hls-shelf">
      <RowList
        label="PDFs"
        keys={keys}
        onKeyDown={(event) => {
          if (event.key !== "F2" || keys.state.current === null) return;
          event.preventDefault();
          renamePdf(keys.state.current);
        }}
      >
        {shown.map((s) => {
          const at = read.get(s.path);
          return <Book key={s.path} source={s} page={at?.page} pages={at?.pages} at={at?.at} quiet={matching !== null && !matching.has(s.path)} onMore={more} />;
        })}
      </RowList>
      {menu && about && <PointMenu x={menu.x} y={menu.y} label={about.title} items={pdfMenuItems(about)} anchor={menu.from ? anchor : undefined} onClose={() => setMenu(null)} />}
    </section>
  );
}
