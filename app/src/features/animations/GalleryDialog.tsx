// The gallery: the vault's own animations and the ready-made ones, to put one in where it was asked for or, from anywhere else, to
// keep and open one. The stills are there at once; the one the keys are on plays beside them after a moment, and only that one.

import "./setup";
import "./place/place.css";

import { type AnimationTheme, AnimationView, readAnimation } from "@kasten-slides/animation";
import type { GalleryItem } from "@kasten-slides/animation/gallery";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Button, IconButton } from "../../ui/Button";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { EmptyState } from "../../ui/States";
import { Modal } from "../../ui/Modal";
import { type ListGroup, useListField, useListKeys, useListState } from "../../ui/useListKeys";
import { said } from "../../lib/said";
import { assetFilesChanged } from "../slides/events";
import { useWorkspace } from "../workspace/store";
import { askForAnimation, type GalleryRequest, openAnimationPanel, writeAnimationByHand } from "./open";
import { AnimationCard, useColumns } from "./place/Card";
import { hasWords, lengthWords } from "./place/facts";
import { useAnimations } from "./place/lists";
import { usePageTheme, VaultAnimation } from "./VaultAnimation";

/** How long the keys rest on one before it plays. */
const REST = 260;
const YOURS = "Yours";

/** One in the list: of the vault (`path`) or ready-made (`text`). */
interface Entry {
  id: string;
  title: string;
  about: string;
  facts: string;
  path?: string;
  text?: string;
}

function readyEntry(item: GalleryItem): Entry {
  const { title, description = "", steps = [] } = readAnimation(item.text).settings;
  return { id: `ready:${item.id}`, title, about: description, facts: lengthWords(steps), text: item.text };
}

/** The ready-made ones by group. They are a file of their own, loaded with the first gallery. */
function useReady(): { groups: { name: string; entries: Entry[] }[] | null; failed: boolean } {
  const [groups, setGroups] = useState<{ name: string; entries: Entry[] }[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    import("@kasten-slides/animation/gallery").then(
      ({ GALLERY }) => {
        if (gone) return;
        const names = [...new Set(GALLERY.map((item) => item.group))];
        setGroups(names.map((name) => ({ name, entries: GALLERY.filter((item) => item.group === name).map(readyEntry) })));
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, []);
  return { groups, failed };
}

export function AnimationGallery({ request, onClose }: { request: GalleryRequest; onClose: () => void }) {
  const client = useWorkspace((s) => s.client);
  const heading = useId();
  const theme = usePageTheme();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const { list: own, problem } = useAnimations();
  const ready = useReady();
  const working = useRef(false);

  const groups = useMemo(() => {
    const yours = (own ?? []).map((one): Entry => ({ id: one.path, title: one.title, about: one.description ?? "", facts: lengthWords(one.steps), path: one.path }));
    return [{ name: YOURS, entries: yours }, ...(ready.groups ?? [])]
      .map(({ name, entries }) => ({ name, entries: entries.filter((entry) => hasWords(query, entry.title, entry.about, name)) }))
      .filter(({ entries }) => entries.length > 0);
  }, [own, ready.groups, query]);
  const rows = useMemo<ListGroup[]>(() => groups.map(({ name, entries }) => ({ id: `group:${name}`, items: entries.map((entry) => entry.id) })), [groups]);
  const entries = useMemo(() => new Map(groups.flatMap((group) => group.entries.map((entry) => [entry.id, entry]))), [groups]);
  const columns = useColumns(list, groups.length > 0);

  /** Puts it in where it was asked for; a ready-made one is kept in the vault first. Without such a place its panel opens. */
  const use = async (id: string | null) => {
    const entry = id === null ? undefined : entries.get(id);
    if (!client || !entry || working.current) return;
    working.current = true;
    try {
      let path = entry.path;
      if (path === undefined) {
        const { settings, code, still } = readAnimation(entry.text!);
        path = (await client.createAnimation({ settings, code, still })).path;
        assetFilesChanged([path]);
      }
      onClose();
      if (request.insert) request.insert(path, entry.title);
      else openAnimationPanel(path);
    } catch (err) {
      said("Could not keep the animation")(err);
    } finally {
      working.current = false;
    }
  };

  const keys = useListKeys({
    rows,
    layout: "gallery",
    columns,
    textOf: (id) => entries.get(id)?.title ?? "",
    // One click only picks it, so that it can be looked at; a second one, or Enter, takes it.
    onOpen: (id, event) => {
      const { type, detail = 0 } = event as { type?: string; detail?: number };
      if (type !== "click" || detail > 1) void use(id);
    },
  });
  const field = useListField(keys, "grid");
  const current = useListState(keys, (state) => state.current);
  const waiting = own === null && problem === null;
  // The first one is there to be looked at, and is what Enter takes. Which is the first is known when the vault's own have been read.
  useEffect(() => {
    if (!waiting && keys.state.current === null) keys.press({ type: "go", to: "first" });
  }, [waiting, keys, rows, current]);

  const picked = current === null ? undefined : entries.get(current);
  return (
    <Modal labelledBy={heading} onClose={onClose} className="kasten-animation-gallery">
      <header className="kasten-animation-gallery-head">
        <h2 id={heading}>Animations</h2>
        <span className="flex-1" />
        <SearchField value={query} onChange={setQuery} placeholder="Find an animation" className="w-60" input={{ ...field, autoFocus: true, spellCheck: false, autoComplete: "off" }} />
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div className="kasten-animation-gallery-body">
        <div ref={list} className="kasten-animation-gallery-list">
          {problem && (
            <p role="status" className="px-2 pt-3 text-13 text-muted">
              Your own animations could not be read. {problem}
            </p>
          )}
          {ready.failed && (
            <p role="status" className="px-2 pt-3 text-13 text-muted">
              The ready-made ones could not be loaded.
            </p>
          )}
          {groups.length === 0 && !waiting && ready.groups && <EmptyState icon="search" title="No animation matches" action={{ label: "Clear the search", run: () => setQuery("") }} />}
          {groups.length > 0 && (
            <RowList label="Animations" keys={keys} still>
              {groups.map((group) => (
                <div key={group.name} role="rowgroup" aria-label={group.name}>
                  <h3 aria-hidden="true">{group.name}</h3>
                  <div role="presentation" className="kasten-animation-grid">
                    {group.entries.map((entry) => (
                      <AnimationCard key={entry.id} id={entry.id} title={entry.title} theme={theme} path={entry.path} text={entry.text} open={entry.id === current} />
                    ))}
                  </div>
                </div>
              ))}
            </RowList>
          )}
        </div>
        <section aria-label="Preview" className="kasten-animation-gallery-view">
          {picked && <Preview entry={picked} theme={theme} />}
        </section>
      </div>
      <footer className="kasten-animation-gallery-foot">
        <Button icon="sparkle" onClick={() => askForAnimation({ insert: request.insert })}>
          Ask AI
        </Button>
        <Button tone="quiet" icon="code" onClick={() => writeAnimationByHand(request.insert)}>
          Write it myself
        </Button>
        <span className="flex-1" />
        <Button tone="primary" disabled={!picked} onClick={() => void use(current)}>
          {request.insert ? "Insert" : picked?.text === undefined ? "Open" : "Keep it"}
        </Button>
      </footer>
    </Modal>
  );
}

/** The picked one: its still at once, and alive when the keys have rested on it. */
function Preview({ entry, theme }: { entry: Entry; theme: AnimationTheme }) {
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setRested(entry.id), REST);
    return () => clearTimeout(timer);
  }, [entry.id]);
  const still = rested !== entry.id;
  return (
    <>
      {entry.path !== undefined ? (
        <VaultAnimation key={entry.id} path={entry.path} still={still} />
      ) : (
        // It came with the app, so it needs no leave to start.
        <AnimationView key={entry.id} file={entry.text!} theme={theme} still={still} trusted />
      )}
      <h3>{entry.title}</h3>
      {entry.about && <p className="text-muted">{entry.about}</p>}
      {entry.facts && <p className="text-12 text-muted">{entry.facts}</p>}
    </>
  );
}
