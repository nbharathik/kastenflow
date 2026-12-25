// A page's links in the right panel, as one list: what links here, what this
// page links to, what points here through a property, the whiteboards it is on
// and the pages that name it without a link, with filters above it. The page's
// small graph and similar notes wait until they are asked for.

import "./links.css";

import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import type { NoteMeta, RelatedNote } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { Button, IconButton } from "../../../ui/Button";
import { PanelGroup } from "../../../ui/SidePanel";
import { useDelayed } from "../../../ui/useDelayed";
import { usePaneId } from "../../workspace/pane-context";
import { useWorkspace } from "../../workspace/store";
import { undoMany } from "../../workspace/undo-many";
import { errorText, type PanelPage } from "../page-edit";
import { linkIn, stillLinked, unlinkIn, type LinkedIn } from "./link-in";
import { filtersOf, rowsOf, similarRows, type Filter, type LinkLists, type LinkRow } from "./link-rows";
import { LinkList } from "./LinkList";
import { linksChanged, linksNow, loadLinks, loadSimilar, similarNow, useLinksStamp } from "./load-links";
import { useLinksView } from "./links-view";

export { loadLinks } from "./load-links";

/** The canvas code is loaded when a graph is first asked for. */
const LocalGraph = lazy(() => import("../../graph/LocalGraph").then((m) => ({ default: m.LocalGraph })));

/** Changes that come together are read once. */
const TOGETHER_MS = 120;
/** Similar notes are looked for this long after all else is shown. */
const REST_MS = 400;

/** Reads something about the page and keeps the last answer on show while it reads again. `now` is what is there already. */
function useRead<T>(path: string, stamp: string, on: boolean, wait: number, now: () => T | null, read: () => Promise<T>): { value: T | null; error: string | null; again: () => void } {
  const held = useRef<{ path: string; value: T } | null>(null);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const [failed, setFailed] = useState<{ path: string; why: string } | null>(null);
  const [round, setRound] = useState(0);
  const ready = now();
  if (ready) held.current = { path, value: ready };
  useEffect(() => {
    if (!on) return;
    let live = true;
    const take = (value: T) => {
      if (!live) return;
      held.current = { path, value };
      setFailed(null);
      draw();
    };
    const timer = setTimeout(() => read().then(take, (err: unknown) => live && setFailed({ path, why: errorText(err) })), held.current?.path === path && !ready ? wait : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [path, stamp, on, round]);
  return { value: held.current?.path === path ? held.current.value : null, error: failed?.path === path ? failed.why : null, again: () => setRound((r) => r + 1) };
}

const mentions = (n: number) => `${n} mention${n === 1 ? "" : "s"}`;

export const LinksGroup = memo(function LinksGroup({ note, page }: { note: NoteMeta; page: PanelPage }) {
  const { client } = page;
  const pane = usePaneId();
  const stamp = useLinksStamp(note);
  const { filter: chosen, setFilter, toggleGraph } = useLinksView.getState();
  const wanted = useLinksView((s) => s.filter);
  const graph = useLinksView((s) => s.graphs.includes(pane));
  const [busy, setBusy] = useState(false);

  const links = useRead<LinkLists>(note.path, stamp.whole, true, TOGETHER_MS, () => linksNow(client, note), () => loadLinks(client, note));
  const lists = links.value;
  // The slowest: after all else, or at once when that is what is looked at.
  const rested = useRested(lists !== null, note.path);
  const similar = useRead<RelatedNote[]>(note.path, stamp.others, lists !== null && (rested || chosen === "similar"), TOGETHER_MS, () => similarNow(client, note), () => loadSimilar(client, note));

  const rows = useMemo(() => (lists ? rowsOf(lists, useWorkspace.getState().notes) : []), [lists]);
  const alike = useMemo(() => similarRows(similar.value ?? [], useWorkspace.getState().notes), [similar.value]);
  const slow = useDelayed(lists === null && links.error === null);

  const link = useCallback(
    async (row: LinkRow) => {
      setBusy(true);
      const { toast } = useWorkspace.getState();
      try {
        const done = await linkIn(client, row.path!, note);
        if (!done) toast(`“${row.title}” has no plain mention of “${note.title}” to link`);
        else sayLinked(client, `Linked “${note.title}” in “${row.title}”`, [done]);
      } catch (err) {
        toast(errorText(err), "failed");
      } finally {
        setBusy(false);
        linksChanged();
      }
    },
    [client, note],
  );
  const linkAll = async (all: readonly LinkRow[]) => {
    setBusy(true);
    const done: LinkedIn[] = [];
    for (const row of all) {
      try {
        const linked = await linkIn(client, row.path!, note);
        if (linked) done.push(linked);
      } catch (err) {
        useWorkspace.getState().toast(errorText(err), "failed");
      }
    }
    setBusy(false);
    linksChanged();
    sayLinked(client, done.length === all.length ? `Linked ${mentions(done.length)}` : `Linked ${done.length} of ${mentions(all.length)}`, done);
  };

  if (!lists) {
    if (links.error) {
      return (
        <PanelGroup name="links" title="Links">
          <p className="kasten-links-line" role="alert">
            Links could not be read: {links.error}
          </p>
          <Button size="sm" onClick={links.again}>
            Try again
          </Button>
        </PanelGroup>
      );
    }
    return slow ? (
      <PanelGroup name="links" title="Links">
        <p className="kasten-links-line">Finding links…</p>
      </PanelGroup>
    ) : null;
  }
  // A page nobody links to can still have notes like it.
  const alone = rows.length === 0;
  if (alone && alike.length === 0) return null;

  const filters = filtersOf(rows, alike.length);
  const filter: Filter = alone ? "similar" : filters.some((f) => f.value === wanted) ? wanted : "all";
  const shown = filter === "all" ? rows : filter === "similar" ? alike : rows.filter((row) => row.sides.has(filter));
  const unlinked = rows.filter((row) => row.sides.has("mentions"));
  const graphLabel = graph ? "Hide the graph" : "Show the graph";
  const menu: MenuEntry[] = alone
    ? []
    : [
        ...(unlinked.length > 0 ? [{ label: `Link all ${mentions(unlinked.length)}`, disabled: busy, onSelect: () => void linkAll(unlinked) }] : []),
        { label: graphLabel, onSelect: () => toggleGraph(pane) },
      ];

  return (
    <PanelGroup
      name="links"
      title={alone ? "Similar notes" : "Links"}
      count={shown.length}
      menu={menu}
      actions={alone ? undefined : <IconButton icon="graph" size="sm" label={graphLabel} active={graph} onClick={() => toggleGraph(pane)} />}
    >
      {graph && !alone && (
        <Suspense fallback={<div className="kasten-links-graph" />}>
          <div className="kasten-links-graph">
            <LocalGraph note={note} onClose={() => toggleGraph(pane)} />
          </div>
        </Suspense>
      )}
      {filters.length > 0 && (
        <div className="kasten-links-filters" role="group" aria-label="Show links">
          {filters.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={value === filter} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <LinkList key={`${note.path}\n${filter}`} rows={shown} filter={filter} title={note.title} busy={busy} onLink={link} />
    </PanelGroup>
  );
});

/** True a while after `ready`, for this page. */
function useRested(ready: boolean, path: string): boolean {
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setRested(path), REST_MS);
    return () => clearTimeout(timer);
  }, [ready, path]);
  return rested === path;
}

/** Says what was linked, with an Undo where every page was only written to by the link. */
function sayLinked(client: PanelPage["client"], text: string, done: readonly LinkedIn[]): void {
  const { toast } = useWorkspace.getState();
  const back = done.filter((linked) => linked.undo);
  if (back.length === 0 || back.length < done.length) return toast(text);
  const [only] = back;
  if (back.length === 1) {
    return toast(text, { label: "Undo", fits: () => stillLinked(client, only!), run: () => unlinkIn(client, only!).finally(linksChanged) });
  }
  toast(text, { label: "Undo", run: undoMany(back, { name: (linked) => linked.title, back: (linked) => unlinkIn(client, linked), did: "put back", gone: "was changed since", then: linksChanged }) });
}
