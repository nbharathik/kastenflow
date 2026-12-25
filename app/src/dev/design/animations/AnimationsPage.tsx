// The dev-only page of the animations (`?design=animations`): every ready example, live, with its code beside it. The code can be
// changed and run, checked the way an AI assistant has it checked, shown in every deck theme, and made into stills and films.

import "./animations.css";

import {
  type AnimationTheme,
  AnimationView,
  type CheckResult,
  checkAnimation,
  DARK,
  editAnimation,
  type FilmKind,
  filmKinds,
  filmOf,
  LIGHT,
  readAnimation,
  sayCheck,
  type Stage,
  standalonePage,
  stepsOf,
  stillOf,
  stillSvg,
  themeFromDeck,
  themeFromPage,
  wasRunning,
  writeAnimation,
} from "@kasten-slides/animation";
import { GALLERY, titleOf } from "@kasten-slides/animation/gallery";
import { useEffect, useMemo, useRef, useState } from "react";

/** A deck as the app exports it to a web page, with its animations alive: they are the ones given here, by their path. */
async function livingDeck(text: string, files: Record<string, string>) {
  const { DeckEngine, loadSlides } = await import("@kasten-slides/wasm");
  // Only now: it brings the fonts of the slides, and an animation made by itself takes along every font its page has.
  const { exportHtmlPage } = await import("@kasten-slides/react/render-host");
  await loadSlides();
  const open = async (path: string) => {
    const file = files[path];
    if (file === undefined) throw new Error(`There is no ${path}.`);
    return { text: file, inputs: {}, known: true, hash: "" };
  };
  const engine = DeckEngine.open(text);
  try {
    const { file, warnings } = await exportHtmlPage(engine.deck, { imageUrl: () => undefined, animations: { open, allow: async () => {} } });
    return { html: new TextDecoder().decode(file.bytes), warnings: warnings.map((w) => w.message) };
  } finally {
    engine.dispose();
  }
}

/** What the drawing scripts call (`scripts/animation-gallery.mjs`, `scripts/site-live.mjs`). */
const tools = { DARK, LIGHT, checkAnimation, editAnimation, filmKinds, filmOf, livingDeck, readAnimation, sayCheck, standalonePage, stepsOf, stillOf, stillSvg, themeFromDeck, wasRunning, writeAnimation, GALLERY };
(window as unknown as { animationTools: typeof tools }).animationTools = tools;

type Look = { name: string; theme: AnimationTheme };

/** The app's page first, then every theme a deck can have. */
function useLooks(): Look[] {
  const [decks, setDecks] = useState<Look[]>([]);
  useEffect(() => {
    void import("@kasten-slides/wasm").then(async (wasm) => {
      await wasm.loadSlides();
      setDecks(
        wasm.builtInThemes().map((name) => {
          const { colors, fonts } = wasm.DeckEngine.create("Look", name).deck.theme;
          return { name, theme: themeFromDeck(colors as unknown as Record<string, string>, { body: fonts.body.family, heading: fonts.heading.family }) };
        }),
      );
    });
  }, []);
  return decks;
}

export function AnimationsPage() {
  const wanted = new URLSearchParams(location.search).get("name");
  const [id, setId] = useState(GALLERY.some((g) => g.id === wanted) ? wanted! : (GALLERY[0]?.id ?? ""));
  const item = GALLERY.find((g) => g.id === id);
  const [text, setText] = useState(item?.text ?? "");
  const file = useMemo(() => {
    try {
      return readAnimation(text);
    } catch {
      return null;
    }
  }, [text]);
  const [code, setCode] = useState(file?.code ?? "");
  const decks = useLooks();
  const [look, setLook] = useState("Page");
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark");
  const [show, setShow] = useState(false);
  const [report, setReport] = useState("");
  const [sheet, setSheet] = useState("");
  const [films, setFilms] = useState<FilmKind[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const stop = useRef<AbortController | null>(null);
  const stage = useRef<Stage | null>(null);
  useEffect(() => void filmKinds().then(setFilms), []);

  const deck = decks.find((d) => d.name === look);
  // `dark` is asked for because the page's own colours change with it.
  const theme = useMemo(() => deck?.theme ?? (look === "Page" ? { ...(dark ? DARK : LIGHT), ...pageTheme() } : LIGHT), [deck, look, dark]);

  /** First the page, then the drawing: its colours are read from the page. */
  const turnDark = (on: boolean) => {
    document.documentElement.dataset.theme = on ? "dark" : "light";
    setDark(on);
  };
  const choose = (next: string) => {
    const found = GALLERY.find((g) => g.id === next)!;
    setId(next);
    setText(found.text);
    setCode(readAnimation(found.text).code);
    setReport("");
    setSheet("");
  };
  const run = () => setText(editAnimation(text, { code }));
  const check = async () => {
    setReport("Checking");
    const result: CheckResult = await checkAnimation(readAnimation(editAnimation(text, { code })));
    setReport(sayCheck(result));
    setSheet(result.sheet ? URL.createObjectURL(result.sheet) : "");
  };
  const film = async (kind: FilmKind) => {
    stop.current = new AbortController();
    setProgress(0);
    try {
      const { blob } = await filmOf(readAnimation(text), { kind, theme, signal: stop.current.signal, onProgress: setProgress });
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${id}.${kind}` });
      link.click();
    } catch (error) {
      setReport(error instanceof DOMException ? "Stopped." : String(error));
    }
    setProgress(null);
  };

  return (
    <div className="anim-page">
      <nav aria-label="Examples">
        <a href="?design">Design system</a>
        {GALLERY.map((g) => (
          <button key={g.id} type="button" className="ui-row" aria-current={g.id === id || undefined} onClick={() => choose(g.id)}>
            {titleOf(g)}
          </button>
        ))}
      </nav>
      <main>
        <div className="anim-bar">
          <label>
            Colours
            <select className="ui-field" value={look} onChange={(e) => setLook(e.target.value)}>
              <option>Page</option>
              {decks.map((d) => (
                <option key={d.name}>{d.name}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={dark} onChange={(e) => turnDark(e.target.checked)} /> Dark
          </label>
          <label>
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Wait at each step
          </label>
          <span className="anim-gap" />
          <button type="button" className="ui-btn" data-size="sm" onClick={() => void check()}>
            Check
          </button>
          {progress === null ? (
            films.map((kind) => (
              <button key={kind} type="button" className="ui-btn" data-size="sm" onClick={() => void film(kind)}>
                {kind.toUpperCase()}
              </button>
            ))
          ) : (
            <button type="button" className="ui-btn" data-size="sm" onClick={() => stop.current?.abort()}>
              Cancel ({Math.round(progress * 100)}%)
            </button>
          )}
        </div>
        {file ? (
          <div className="anim-slide" style={deck ? { background: theme.background } : undefined}>
            <AnimationView key={id} ref={stage} file={file} theme={theme} show={show} onKey={undefined} />
          </div>
        ) : (
          <p>There is no example yet.</p>
        )}
        {report && <pre className="anim-report">{report}</pre>}
        {sheet && <img className="anim-sheet" src={sheet} alt="The start, middle and end of each step" />}
      </main>
      <section aria-label="Code">
        <textarea className="ui-field" spellCheck={false} aria-label="Code of the animation" value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="button" className="ui-btn" data-variant="primary" onClick={run} disabled={code === file?.code}>
          Run
        </button>
      </section>
    </div>
  );
}
/** The page's own colours, as the app has them now. */
function pageTheme(): Partial<AnimationTheme> {
  const { background, text, accent, font } = themeFromPage(document.body);
  return { background, text, accent, font };
}
