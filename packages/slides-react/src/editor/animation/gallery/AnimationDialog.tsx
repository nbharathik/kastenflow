import { AnimationGallery, type AnimationTile, type AnimationTiles, findTiles } from "@kasten-slides/animation/ui";
import { type FormEvent, type JSX, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { lookOf } from "../../../animation/look.ts";
import { colorOf, layoutOf } from "../../../theme/index.ts";
import type { AnimationEntry } from "../../animation-host.ts";
import { COMMANDS, runCommand } from "../../commands/index.ts";
import type { DialogProps } from "../../dialogs/types.ts";
import { focusHome, lastEditorRoot } from "../../focus/home.ts";
import { TextButton } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { insertAnimation, keepAnimation } from "../insert.ts";
import { starterText } from "./starter.ts";
import { EXAMPLES, MINE, examples, pageTiles, vaultTile } from "./tiles.ts";
import "./animation-dialog.css";

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Insert → Animation…: the animations of the vault and the ready examples, each playing while it is pointed at. A click or Enter puts one
 * on the slide. The quiet buttons are for one that is not there yet: asked of the assistant, written by hand, or taken from a page.
 */
export function AnimationDialog({ session, ui, onClose }: DialogProps): JSX.Element | null {
  const { host } = session;
  const { animations } = host;
  const { theme } = session.deck;
  const look = useMemo(() => lookOf(theme, colorOf(theme, (session.slide.background ?? layoutOf(theme, session.slide.layout)?.background)?.color ?? "bg1")), [theme, session]);
  const [mine, setMine] = useState<AnimationEntry[] | null>(null);
  const [ready, setReady] = useState<Awaited<ReturnType<typeof examples>> | null>(null);
  const [page, setPage] = useState<{ title: string; tiles: AnimationTile[] } | null>(null);
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState(false);
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState(false);
  /** The host's own window to choose a page is open: this one steps aside, or it would cover it. */
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    const fail = (error: unknown) => !gone.current && setProblem(words(error));
    // The examples are there at once, whatever the vault says of its own.
    void examples().then((found) => !gone.current && setReady(found), fail);
    void (animations?.list?.() ?? Promise.resolve([])).then(
      (found) => !gone.current && setMine(found),
      (error: unknown) => {
        if (gone.current) return;
        setMine([]);
        fail(error);
      },
    );
    return () => {
      gone.current = true;
    };
  }, [animations]);
  useEffect(() => field.current?.focus(), [asking]);

  const groups = useMemo((): AnimationTiles[] => {
    if (page) return [{ name: page.title, tiles: page.tiles }];
    if (!animations || mine === null || !ready) return [];
    return [
      { name: MINE, tiles: mine.map((entry) => vaultTile(animations, entry)) },
      { name: EXAMPLES, tiles: ready.tiles },
    ];
  }, [animations, mine, ready, page]);
  const shown = useMemo(() => findTiles(groups, query), [groups, query]);

  if (!animations?.create || choosing) return null;

  /** Does the work, closes, and says what went wrong where it was asked for. */
  const work = async (run: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await run();
    } catch (error) {
      if (!gone.current) setProblem(words(error));
    } finally {
      if (!gone.current) setBusy(false);
    }
  };
  const put = async (path: string): Promise<boolean> => {
    if (gone.current || (await insertAnimation(session, path)) === undefined) return false;
    onClose();
    return true;
  };
  const pick = (tile: AnimationTile) =>
    void work(async () => {
      const text = page ? undefined : ready?.texts.get(tile.id);
      const done = await put(text === undefined ? tile.id : await keepAnimation(animations, text));
      // The slide has the keys, with the new picture selected: after the host's own window this one was given the focus from there.
      if (done) requestAnimationFrame(() => focusHome(lastEditorRoot()));
    });
  const write = () =>
    void work(async () => {
      const path = await animations.create?.({ title: "My animation", text: await starterText(animations) });
      if (path !== undefined && (await put(path)) && COMMANDS.has("edit.animation-code")) await runCommand("edit.animation-code", { session, ui });
    });
  const fromPage = () =>
    void work(async () => {
      setChoosing(true);
      const chosen = await Promise.resolve(host.pickPage?.()).finally(() => !gone.current && setChoosing(false));
      const read = chosen ? await host.readPage?.(chosen.path) : undefined;
      if (!read || gone.current) return;
      setQuery("");
      setPage({ title: `In “${read.title}”`, tiles: pageTiles(animations, read.markdown, animations.list ? mine : null) });
    });
  const ask = (event: FormEvent) => {
    event.preventDefault();
    const prompt = wish.trim();
    if (!prompt) return;
    const slideId = session.state.slideId;
    onClose();
    ui.openDock("ai");
    animations.ask?.({ prompt, slideId });
  };

  /** Esc takes back one thing at a time: the wish, the page, the search, the dialog. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    if (asking) setAsking(false);
    else if (query !== "") setQuery("");
    else if (page) setPage(null);
    else return;
    event.preventDefault();
    event.stopPropagation();
    field.current?.focus();
  };
  const onFieldKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      body.current?.querySelector<HTMLElement>('[data-tile][tabindex="0"]')?.focus();
    } else if (event.key === "Enter" && query.trim() !== "" && shown[0]?.tiles[0]) {
      event.preventDefault();
      pick(shown[0].tiles[0]);
    }
  };

  return (
    <Dialog title="Animation" width={840} onClose={onClose}>
      <div className="ks-an" onKeyDown={onKeyDown}>
        {asking ? (
          <form className="ks-an-bar" onSubmit={ask}>
            <input ref={field} className="ks-input" aria-label="What should it show?" placeholder="What should it show, such as how a hash table grows" value={wish} onChange={(event) => setWish(event.target.value)} />
            <TextButton onClick={() => setAsking(false)}>Back</TextButton>
            <TextButton primary type="submit" disabled={wish.trim() === ""}>
              Ask
            </TextButton>
          </form>
        ) : (
          <div className="ks-an-bar">
            <span className="ks-an-search">
              <Icon name="search" size={14} />
              <input ref={field} type="search" data-autofocus="" className="ks-input" aria-label="Search animations" placeholder="Search animations" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onFieldKeys} />
            </span>
            {animations.ask ? <TextButton onClick={() => setAsking(true)}>Ask AI…</TextButton> : null}
            <TextButton disabled={busy} onClick={write}>
              Write it myself
            </TextButton>
            {page ? (
              <TextButton onClick={() => setPage(null)}>Show all</TextButton>
            ) : host.pickPage && host.readPage ? (
              <TextButton disabled={busy} onClick={fromPage}>
                From a page…
              </TextButton>
            ) : null}
          </div>
        )}
        {problem ? (
          <p className="ks-an-note is-error" role="alert">
            {problem}
          </p>
        ) : null}
        <div ref={body} className="ks-an-list">
          <AnimationGallery label="Animations" groups={shown} theme={look} onPick={pick} onLeave={() => field.current?.focus()} ready={animations.ready ? () => animations.ready?.() ?? Promise.resolve() : undefined} disabled={busy} />
          {groups.length > 0 && shown.length === 0 ? (
            <p className="ks-an-note" role="status">
              {query.trim() !== "" ? "No animation has these words." : "This page shows no animations."}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
