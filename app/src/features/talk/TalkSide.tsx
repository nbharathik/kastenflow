import "./talk.css";

import { presenting } from "@kasten-slides/react";
import type { Slide } from "@kasten-slides/wasm";
import { isSpoken } from "@kasten-slides/wasm";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";
import { said } from "../../lib/said";
import { useGone } from "../../lib/use-kept";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { openLayer } from "../../ui/layers";
import { ResizeHandle } from "../../ui/ResizeHandle";
import { ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import { setTalk } from "../pages/editor/talk/api";
import type { PageEditorHandle } from "../pages/editor/PageEditor";
import { useDecks } from "../slides/store";
import { setLayout, SLIDES_THEME } from "../workspace/page/page-layout";
import type { PageSession } from "../workspace/page/page-session";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { usePaneId } from "../workspace/pane-context";
import { TALK_WIDTH, usePrefs } from "../workspace/prefs";
import { LooksPopup } from "./LooksPopup";
import { registerTalk } from "./open-talks";
import { TalkPlace } from "./place";
import type { Shown } from "./plan";
import { SlideList } from "./SlideList";
import { setTalkPane, toggleTalk, useSlidesShown, useTalkPanes } from "./state";
import { themeEntries, themeTitle } from "./theme-menu";
import { USUAL_THEME } from "./theme";
import { useTalkEngine } from "./use-theme";
import { useTalkSlides } from "./use-slides";

/** A pane narrower than this has the page or its slides, not both. */
const BESIDE_MIN = 760;
/** The page keeps at least this much beside its slides. */
const PAGE_MIN = 440;

export interface TalkSideProps {
  client: VaultClient;
  session: PageSession;
  note: NoteMeta;
  /** The page's title as it is typed. */
  title: string;
  /** Its `slides-theme`. */
  theme: string | undefined;
  body: BodyStore;
  editor: RefObject<PageEditorHandle | null>;
  ready: number;
  /** The page's text, for the marks at what is said. */
  root: RefObject<HTMLDivElement | null>;
}

/** The width the page and its slides have together, whatever else is open beside them; 0 until it is known. */
function useRoom(side: RefObject<HTMLElement | null>, root: RefObject<HTMLElement | null>, shown: boolean): number {
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const page = root.current?.closest<HTMLElement>(".kasten-page-main");
    if (!page) return;
    const read = () => {
      const own = side.current;
      const beside = own && !own.classList.contains("is-over") ? own.offsetWidth : 0;
      if (page.offsetWidth > 0) setRoom(page.offsetWidth + beside);
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(atOnce(read));
    watch.observe(page);
    return () => watch.disconnect();
  }, [side, root, shown]);
  return room;
}

/** Beside a page that is a talk: its slides as they are written, and the marks in the page at what is only said. */
export default function TalkSide(props: TalkSideProps) {
  const { client, session, note, title, theme, body, editor, ready, root } = props;
  const pane = usePaneId();
  const shown = useSlidesShown(pane);
  const side = useRef<HTMLElement>(null);
  const room = useRoom(side, root, shown);
  const narrow = room > 0 && room < BESIDE_MIN;
  const engine = useTalkEngine(client, theme);
  const loaded = engine.theme !== null;

  useLayoutEffect(() => {
    if (room > 0) setTalkPane(pane, { narrow, over: narrow && (useTalkPanes.getState().of[pane]?.over ?? false) });
  }, [pane, room, narrow]);
  useGone(() => setTalkPane(pane, null));

  const marked = useRef(false);
  // The page marks what is said and not shown, by the rule the slides go by.
  useEffect(() => {
    const page = root.current;
    if (!page || ready === 0) return;
    marked.current = true;
    setTalk(page, true, loaded ? isSpoken : null);
    return () => {
      marked.current = false;
      // Only on a page that goes on without its slides. When the page itself goes, its editor is on its way out and takes no change.
      queueMicrotask(() => {
        if (!marked.current && page.getClientRects().length > 0) setTalk(page, false, null);
      });
    };
  }, [root, ready, loaded]);

  // What a command takes when it presents this page: its words now, and where the caret is.
  const [place] = useState(() => new TalkPlace(editor, root));
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    return registerTalk({
      path: () => session.path,
      source() {
        const now = latest.current;
        now.editor.current?.flush();
        return { path: session.path, id: session.id, title: now.title.trim() || now.note.title, project: now.note.project ?? null, body: now.body.get(), theme: now.theme };
      },
      spot: () => place.spot(),
    });
  }, [session, place]);

  if (!shown || room === 0) return null;
  return <SlidesPane {...{ client, session, note, title, theme, body, editor, ready, root, engine, place, side, pane, room, narrow }} />;
}

interface PaneProps extends TalkSideProps {
  engine: ReturnType<typeof useTalkEngine>;
  place: TalkPlace;
  side: RefObject<HTMLElement | null>;
  pane: string;
  room: number;
  narrow: boolean;
}

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

function SlidesPane({ session, note, title, theme, body, editor, ready, engine, place, side, pane, room, narrow }: PaneProps) {
  const { talk, problem, sync } = useTalkSlides({ page: note.path, maker: engine.maker, body, title, editor, place, ready });
  const kept = usePrefs((s) => s.talkWidth);
  const most = narrow ? Math.max(TALK_WIDTH.min, room - 40) : Math.min(TALK_WIDTH.max, room - PAGE_MIN);
  const width = Math.min(most, kept);
  const [choosing, setChoosing] = useState(false);
  const [trial, setTrial] = useState<{ key: number; slide: Slide } | null>(null);
  const looksButton = useRef<HTMLButtonElement>(null);
  const current = talk.slides.find((one) => one.key === talk.current);

  // Over the page, Escape puts them away.
  useEffect(() => {
    if (!narrow) return;
    const layer = openLayer();
    // The Escape that ends a show is the show's: asked before anything has answered the key.
    let showing = false;
    const before = () => {
      showing = presenting();
    };
    const onKey = (event: KeyboardEvent) => {
      if (showing || event.key !== "Escape" || event.defaultPrevented || !layer.isTop()) return;
      event.preventDefault();
      setTalkPane(pane, { narrow: true, over: false });
    };
    window.addEventListener("keydown", before, true);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", before, true);
      document.removeEventListener("keydown", onKey);
      layer.close();
    };
  }, [narrow, pane]);

  const go = useCallback((shown: Shown) => place.goTo(shown.plan.section, shown.plan.firstBlock), [place]);
  const tryLook = (slide: Slide | null) => setTrial(slide && current ? { key: current.key, slide } : null);
  const keepLook = (look: string | null) => {
    setChoosing(false);
    if (!current || look === current.plan.look) return;
    editor.current?.talk().setLook(current.plan.section, look, current.plan.part);
    // The slide it was tried on is the slide it is now: no step back to the old look in between.
    sync();
  };

  const why = engine.problem ?? problem;
  return (
    <aside ref={side} className={`kasten-talk${narrow ? " is-over" : ""}`} style={{ width }} aria-label="Slides of this page">
      <ResizeHandle label="Width of the slides" edge="left" width={width} min={TALK_WIDTH.min} max={most} initial={TALK_WIDTH.initial} onChange={(next) => side.current?.style.setProperty("width", `${next}px`)} onCommit={(talkWidth) => usePrefs.getState().set({ talkWidth })} />
      <header className="kasten-talk-bar">
        <ThemeButton session={session} theme={engine.theme?.name ?? theme ?? USUAL_THEME} ready={engine.theme !== null} />
        <Button ref={looksButton} tone="quiet" aria-haspopup="dialog" aria-expanded={choosing} disabled={!current || !engine.maker || current.plan.kind !== "slide"} onClick={() => setChoosing((on) => !on)}>
          Another look
        </Button>
        <span className="flex-1" />
        <Menu label="More for these slides" buttonClass="ui-icon-btn" items={moreEntries(note)}>
          <Icon name="more" />
        </Menu>
        <Button tone="primary" title="Present from this slide (Shift: from the start)" disabled={talk.slides.length === 0} onClick={(event) => present(note, event.shiftKey ? "start" : "current")}>
          Present
        </Button>
      </header>
      {choosing && current && engine.maker && talk.deck && <LooksPopup key={current.key} maker={engine.maker} deck={talk.deck} plan={current.plan} anchor={looksButton} onTry={tryLook} onKeep={keepLook} onClose={() => setChoosing(false)} />}
      {why !== null && talk.slides.length === 0 ? (
        <ErrorState title="The slides could not be drawn" message={why} onRetry={engine.problem !== null ? engine.retry : sync} />
      ) : talk.deck === null ? (
        <Wait label="Drawing the slides" className="kasten-talk-wait" />
      ) : (
        <SlideList deck={talk.deck} slides={talk.slides} current={talk.current} trial={trial} onGo={go} />
      )}
    </aside>
  );
}

function present(note: NoteMeta, from: "start" | "current", presenter = false): void {
  void import("./make").then((m) => m.presentTalk(note, from, { presenter })).catch(said("Presenting failed"));
}

function moreEntries(note: NoteMeta): MenuEntry[] {
  const make = () => import("./make");
  return [
    { label: "Present from the start", icon: icon("present"), hint: "Shift+click", onSelect: () => present(note, "start") },
    { label: "Present with your notes", icon: icon("monitor"), onSelect: () => present(note, "current", true) },
    "divider",
    { label: "Make a deck", icon: icon("template"), onSelect: () => void make().then((m) => m.makeDeckOf(note)).catch(said("Could not make the deck")) },
    { label: "Export as PowerPoint", icon: icon("download"), onSelect: () => void make().then((m) => m.exportTalk(note, "pptx")).catch(said("The export failed")) },
    { label: "Export as PDF", icon: icon("download"), onSelect: () => void make().then((m) => m.exportTalk(note, "pdf")).catch(said("The export failed")) },
    "divider",
    { label: "Show as a plain page", icon: icon("page"), command: "talk-page", onSelect: () => toggleTalk(note) },
  ];
}

/** The theme's name, which opens the others. */
function ThemeButton({ session, theme, ready }: { session: PageSession; theme: string; ready: boolean }) {
  const templates = useDecks((s) => s.templates);
  const listed = useDecks((s) => s.loaded);
  useEffect(() => {
    if (!listed) void useDecks.getState().load();
  }, [listed]);
  const items = useMemo(() => (ready ? themeEntries(theme, templates, (name) => setLayout(session, SLIDES_THEME, name === USUAL_THEME ? null : name)) : []), [ready, theme, templates, session]);
  const title = themeTitle(theme, templates);
  return (
    <Menu label={`Theme of the slides: ${title}`} align="left" wrapClass="kasten-talk-theme" buttonClass="ui-btn is-quiet" items={items}>
      <span className="kasten-talk-theme-name">{title}</span>
      <Icon name="chevron-down" className="size-3.5" />
    </Menu>
  );
}
