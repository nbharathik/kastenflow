import "./storyboard.css";

import { builtInThemes, loadSlides } from "@kasten-slides/wasm";
import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { say } from "../../../../lib/say";
import { Button } from "../../../../ui/Button";
import { Modal } from "../../../../ui/Modal";
import { Words } from "../../../../ui/Words";
import { MINE } from "../../../slides/make-deck";
import { slideShapes } from "../../../slides/TemplateGallery";
import { useDecks } from "../../../slides/store";
import { titleOf } from "../../../workspace/names";
import { useWorkspace } from "../../../workspace/store";
import { projects } from "../../../workspace/tree";
import { type Generated, deckName, generateDeck } from "./generate";
import { back, forward, startOf, stepTo } from "./history";
import { caretIn, placeCaret } from "./Line";
import { type Row, edit, entriesOf, leaveOut, merge, move, nameOf, rowsOf, split, tally } from "./model";
import { PagesDialog } from "./PagesDialog";
import { picturesIn, usePictures } from "./pictures";
import { type RowActions, RowEditor } from "./RowEditor";
import { SCROLLS } from "./SlidePicture";
import { type StoryboardRequest, useStoryboard } from "./state";

const SELECT = "h-8 max-w-[180px] rounded-md border border-line bg-canvas px-2 text-13 text-ink";

/** What to tell about a deck that was made, when there is something to tell. */
function Report({ made, leftOut, onOpen }: { made: Generated; leftOut: string[]; onOpen(): void }) {
  return (
    <section aria-label="What was made" className="mt-3 flex flex-col gap-2">
      <p className="text-13">
        Made the deck with {made.slides === 1 ? "1 slide" : `${made.slides} slides`}, after its title slide.
      </p>
      {made.omitted.length > 0 && (
        <ul aria-label="Left out or not kept in step" className="flex flex-col gap-1 rounded-lg border border-line p-2 text-13">
          {made.omitted.map((item, i) => (
            <li key={`${item.entry}-${item.what}-${i}`}>{item.reason}</li>
          ))}
        </ul>
      )}
      {leftOut.length > 0 && <p className="text-13 text-muted">Left out in the storyboard: {leftOut.join(", ")}.</p>}
      <div className="flex justify-end">
        <Button tone="primary" onClick={onOpen}>
          Open the deck
        </Button>
      </div>
    </section>
  );
}

/** What has the focus, to give it back when a row that holds it is moved. */
function held(): (() => void) | null {
  const active = document.activeElement as HTMLElement | null;
  if (!active?.closest("[data-row-key]")) return null;
  const caret = active.getAttribute("role") === "textbox" ? caretIn(active) : null;
  return () => {
    if (!active.isConnected || document.activeElement === active) return;
    if (caret === null) active.focus({ preventScroll: true });
    else placeCaret(active, caret);
  };
}

/**
 * The slides a page (or several) would make, before any exists: each is a picture of the slide with its words beside it, which can be reordered,
 * merged, split, left out and rewritten, every change with an undo of its own. Make the deck builds it in one go.
 */
export function StoryboardDialog({ request }: { request: StoryboardRequest }) {
  const { note } = request;
  const notes = useWorkspace((s) => s.notes);
  const [history, setHistory] = useState(() => request.left?.history ?? startOf(rowsOf(request.entries)));
  const rows = history.now;
  const [title, setTitle] = useState(() => request.left?.title ?? deckName(titleOf(note)));
  const [project, setProject] = useState(request.left?.project ?? note.project ?? "");
  const [template, setTemplate] = useState(request.left?.template ?? "Light");
  const [shape, setShape] = useState(request.left?.shape ?? "16:9");
  const [themes, setThemes] = useState<string[]>(["Light"]);
  const [own, setOwn] = useState<{ path: string; title: string }[]>([]);
  const [shapes, setShapes] = useState(() => [{ name: "16:9" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [made, setMade] = useState<Generated | null>(null);
  const [current, setCurrent] = useState(rows[0]?.key ?? "");
  const list = useRef<HTMLUListElement>(null);
  /** Where the focus goes once the rows are drawn again. */
  const focusNext = useRef<(() => void) | null>(null);

  useEffect(() => {
    let live = true;
    void loadSlides().then(() => {
      if (!live) return;
      setThemes(builtInThemes());
      setShapes(slideShapes());
    });
    const client = useWorkspace.getState().client;
    void client?.deckTemplates().then(
      (found) => live && setOwn(found.filter((deck) => !deck.problem).map((deck) => ({ path: deck.path, title: deck.title }))),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  const isOwn = template.startsWith(MINE);
  const shown = useMemo(() => picturesIn(rows.map((row) => row.entry)), [rows]);
  const pictures = usePictures(template, isOwn ? "" : shape, shown);
  const { slides, leftOut } = tally(rows);
  const names = useMemo(() => rows.map((row, i) => (row.leftOut ? nameOf(row.entry, i) : null)).filter((name): name is string => name !== null), [rows]);

  // Closed with work in it, it can be opened again as it was.
  const close = () => {
    useStoryboard.getState().hide();
    if (made || history.past.length === 0) return;
    const left = { history, title, project, template, shape };
    useWorkspace.getState().toast("Closed the storyboard. No deck was made.", { label: "Open again", run: () => useStoryboard.getState().show({ ...request, left }) });
  };

  const picture = (key: string) => list.current?.querySelector<HTMLElement>(`[data-row-key="${key}"] [data-sb-picture]`);
  const goTo = (key: string | undefined) => {
    if (!key) return;
    setCurrent(key);
    const target = picture(key);
    target?.focus({ preventScroll: true });
    target?.closest("li")?.scrollIntoView?.({ block: "nearest" });
  };
  useLayoutEffect(() => {
    const focus = focusNext.current;
    focusNext.current = null;
    focus?.();
  }, [rows]);

  /** Goes on to `next`, as a step of undo. */
  const change = (next: Row[], field: string | null, focus: (() => void) | null = null) => {
    setNotice(null);
    if (next === rows) return;
    focusNext.current = focus;
    setHistory(stepTo(history, next, field, performance.now()));
  };
  const place = (key: string) => rows.findIndex((row) => row.key === key);
  const actions: RowActions = {
    edit: (key, what, field) => change(edit(rows, place(key), what), field && `${key} ${field}`),
    move: (key, by) => {
      const from = place(key);
      const next = move(rows, from, from + by);
      if (next === rows) return;
      const refocus = held();
      change(next, null, () => {
        refocus?.();
        list.current?.querySelector(`[data-row-key="${key}"]`)?.scrollIntoView?.({ block: "nearest" });
      });
      say(`Slide ${from + by + 1} of ${rows.length}`, { about: "storyboard" });
    },
    merge: (key) => {
      const from = place(key);
      const next = merge(rows, from);
      change(next, null, () => goTo(next[from]?.key));
    },
    split: (key, at) => {
      const from = place(key);
      const next = split(rows, from, at);
      if (next === rows) return setNotice("Put the cursor in the line that starts the next slide, then split.");
      change(next, null, () => {
        const title = list.current?.querySelector<HTMLInputElement>(`[data-row-key="${next[from + 1]?.key}"] input`);
        title?.focus();
        title?.select();
      });
    },
    leaveOut: (key, out) => change(leaveOut(rows, place(key), out), null, () => document.activeElement === document.body && goTo(key)),
    step: (key, by) => goTo(rows[place(key) + by]?.key),
    current: setCurrent,
  };
  // The rows are given one set of actions for as long as the dialog is open, so typing in one draws that one again and not the others.
  const latest = useRef(actions);
  latest.current = actions;
  const [steady] = useState<RowActions>(() => ({
    edit: (...of) => latest.current.edit(...of),
    move: (...of) => latest.current.move(...of),
    merge: (...of) => latest.current.merge(...of),
    split: (...of) => latest.current.split(...of),
    leaveOut: (...of) => latest.current.leaveOut(...of),
    step: (...of) => latest.current.step(...of),
    current: (...of) => latest.current.current(...of),
  }));

  // Undo and redo, wherever the focus is but in the deck's name, which has its own.
  const onKeyDown = (event: KeyboardEvent) => {
    if (made || !(event.ctrlKey || event.metaKey) || event.altKey || (event.target as HTMLElement).dataset.ownUndo !== undefined) return;
    const key = event.key.toLowerCase();
    const way = key === "z" ? (event.shiftKey ? forward : back) : key === "y" && !event.shiftKey ? forward : null;
    if (!way) return;
    event.preventDefault();
    event.stopPropagation();
    const next = way(history);
    if (next === history) return;
    setNotice(null);
    focusNext.current = () => document.activeElement === document.body && goTo((next.now.find((row) => row.key === current) ?? next.now[0])?.key);
    setHistory(next);
  };

  const make = async () => {
    const client = useWorkspace.getState().client;
    if (!client || busy || slides === 0) return;
    setBusy(true);
    setError(null);
    try {
      const done = await generateDeck(client, { title, project: project || null, entries: entriesOf(rows), template, shape: isOwn ? "" : shape });
      await useDecks.getState().load();
      if (done.omitted.length === 0 && names.length === 0) {
        open(done);
        useWorkspace.getState().toast(`Made “${deckName(title)}” from ${slides === 1 ? "1 slide" : `${slides} slides`}.`);
      } else {
        setMade(done);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const open = (done: Generated) => {
    useStoryboard.getState().hide();
    useWorkspace.getState().openPath(done.path);
  };

  const label = request.pages ? "Make a talk from pages" : "Turn sections into a deck";
  let number = 0;
  return (
    <Modal label={label} onClose={close} className={made ? "w-[min(560px,96vw)] p-5" : "flex h-[92vh] w-[min(1160px,96vw)] flex-col p-5"}>
      <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onKeyDown}>
        <h2 className="text-16 font-semibold">{label}</h2>
        {made ? (
          <Report made={made} leftOut={names} onOpen={() => open(made)} />
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                aria-label="Name of the deck"
                placeholder="Name of the deck"
                data-own-undo=""
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="h-8 min-w-[200px] flex-1 rounded-md border border-line bg-canvas px-2.5 text-14 text-ink outline-none focus:border-accent"
              />
              <select aria-label="Project" title="Project" value={project} onChange={(event) => setProject(event.target.value)} className={SELECT}>
                <option value="">No project</option>
                {projects(notes).map((p) => (
                  <option key={p.path} value={p.project ?? ""}>
                    {p.title}
                  </option>
                ))}
              </select>
              <select aria-label="Template" title="Template" value={template} onChange={(event) => setTemplate(event.target.value)} className={SELECT}>
                <optgroup label="Built in">
                  {themes.map((theme) => (
                    <option key={theme} value={theme}>
                      {theme}
                    </option>
                  ))}
                </optgroup>
                {own.length > 0 && (
                  <optgroup label="Yours">
                    {own.map((deck) => (
                      <option key={deck.path} value={`${MINE}${deck.path}`}>
                        {deck.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <select aria-label="Slide shape" value={isOwn ? "" : shape} disabled={isOwn} onChange={(event) => setShape(event.target.value)} className={SELECT} title={isOwn ? "A template of your own sets the shape" : "Slide shape"}>
                {isOwn && <option value="">The template's</option>}
                {shapes.map((choice) => (
                  <option key={choice.name} value={choice.name}>
                    {choice.name}
                  </option>
                ))}
              </select>
            </div>

            <ul ref={list} aria-label="Slides" {...{ [SCROLLS]: "" }} className="mt-3 min-h-0 flex-1 overflow-auto">
              {rows.map((row, i) => {
                if (!row.leftOut) number += 1;
                return <RowEditor key={row.key} row={row} index={i} count={rows.length} slide={Math.max(number, 1)} slides={slides} pictures={pictures} current={row.key === current} actions={steady} />;
              })}
            </ul>
            {error && (
              <p role="alert" className="mt-2 text-13 text-danger">
                {error}
              </p>
            )}
            <div className="mt-3 flex items-center justify-between gap-3">
              <p role="status" className="min-w-0 text-12 text-muted">
                {notice ?? `${slides === 1 ? "1 slide" : `${slides} slides`} after the title slide${leftOut > 0 ? `, ${leftOut} left out` : ""}.`}
              </p>
              <div className="flex items-center gap-2">
                <Button onClick={close}>Cancel</Button>
                <Button tone="primary" disabled={slides === 0 || busy || title.trim() === ""} onClick={() => void make()}>
                  <Words room="Make the deck">{busy ? "Making…" : "Make the deck"}</Words>
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** The dialog, when it is asked for: choosing the pages of a project first, or the storyboard itself. */
export function StoryboardHost() {
  const request = useStoryboard((s) => s.request);
  const choosing = useStoryboard((s) => s.choosing);
  if (request) return <StoryboardDialog request={request} />;
  return choosing ? <PagesDialog key={choosing.path} project={choosing} /> : null;
}
