// An animation on a page, in a deck or in full screen: first its still, then the living thing in the same place, so nothing jumps.
// Under it is a row of controls: always there in a window of its own, and on a page once the animation is clicked or reached by the
// keyboard. A deck leaves the row out and drives it by hand.

import "./animation.css";

import { type CSSProperties, type KeyboardEvent, type Ref, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";

import { type AnimationFile, readAnimation, stillSvg } from "./file";
import { fontCss } from "./fonts";
import { Icon } from "./icons";
import type { AnimationEvent, PlayerOptions, PlayerState, PointerMove } from "./player";
import { createStage, type Stage, type StageState } from "./stage";
import { type AnimationTheme, LIGHT, recolour, withoutPaper } from "./theme";

export interface AnimationViewProps {
  /** The file's text, or what was read from it. */
  file: string | AnimationFile;
  /** The values of inputs that are files of the vault, by the input's name. */
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  /** Whether this program may start by itself; one that nobody has allowed waits for a click on Play. */
  trusted?: boolean;
  onTrust?: () => void;
  /** Starts when it comes into sight. What the file says when it is left out. */
  auto?: boolean;
  /** A show: it waits at the end of each step, and keys it has no use for are handed on. */
  show?: boolean;
  /** Leaves out the row and the Play button; the view is then driven through `ref`. */
  bare?: boolean;
  /** Keeps still: for a list, a print or an editor. */
  still?: boolean;
  /** One thing among others, on a page or a whiteboard: the row waits until the animation is picked. */
  quiet?: boolean;
  /** In a show: whether it stands on the screen (true) or is only got ready behind it (false). */
  front?: boolean;
  /** Where to begin: what `snapshot()` of another view gave. */
  start?: PlayerOptions["start"];
  onState?: (state: StageState) => void;
  onEvent?: (event: AnimationEvent) => void;
  onPointer?: (move: PointerMove) => void;
  onKey?: PlayerOptions["onKey"];
  className?: string;
  style?: CSSProperties;
  ref?: Ref<Stage | null>;
}

/** Whether motion is unwanted: the app's own setting first (`data-motion` on the page), then the computer's. */
export function useCalm(): boolean {
  const ask = (): boolean => {
    const own = typeof document === "undefined" ? undefined : document.documentElement.dataset.motion;
    return own === "off" || (own !== "on" && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  };
  const [calm, setCalm] = useState(ask);
  useEffect(() => {
    const look = () => setCalm(ask());
    const media = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    media?.addEventListener("change", look);
    const page = new MutationObserver(look);
    page.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => {
      media?.removeEventListener("change", look);
      page.disconnect();
    };
  }, []);
  return calm;
}

const address = (file: AnimationFile, inner: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stillSvg(file, inner))}`;
/** The still in the page's colours. A picture made of pixels keeps its own colours, and so its own paper as well. */
const inColours = (file: AnimationFile, theme: AnimationTheme): string => (/<image\b/.test(file.still) ? file.still : withoutPaper(recolour(file.still, theme)));
/** The still as an address for `<img>`: its colours are the page's, and nothing in it can run. */
export const stillUrl = (file: AnimationFile, theme: AnimationTheme = LIGHT): string => address(file, inColours(file, theme));
/** The same with its fonts in it: a picture can use none of the page's own. */
export async function stillWithFonts(file: AnimationFile, theme: AnimationTheme): Promise<string> {
  const inner = inColours(file, theme);
  const css = await fontCss(inner);
  return css ? address(file, `<style>${css}</style>${inner}`) : address(file, inner);
}

const IDLE: StageState = { phase: "still", waits: null, player: null };

export function AnimationView(props: AnimationViewProps) {
  const { theme = LIGHT, bare = false, show = false, still = false, quiet: waits = false, className, style, ref } = props;
  const file = useMemo(() => {
    if (typeof props.file !== "string") return props.file;
    try {
      return readAnimation(props.file);
    } catch {
      return null;
    }
  }, [props.file]);
  const wrap = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<StageState>(IDLE);
  const [over, setOver] = useState(false);
  const calm = useCalm();
  const about = useId();
  const latest = useRef(props);
  latest.current = props;
  const calmNow = useRef(calm);
  calmNow.current = calm;
  const quiet = useRef(0);

  const look = JSON.stringify(theme);
  const inputs = JSON.stringify(props.inputs ?? null);
  // A new program, other inputs or other colours are a new stage; it goes on at the moment where the old one stood.
  const kept = useRef<{ file: AnimationFile; start: PlayerOptions["start"] } | null>(null);
  useEffect(() => {
    if (!file || still || !holder.current) return;
    const now = latest.current;
    const made = createStage({
      holder: holder.current,
      file,
      inputs: now.inputs,
      theme,
      trusted: now.trusted,
      auto: now.auto,
      hold: now.show === true,
      calm: calmNow.current,
      front: now.front,
      start: kept.current?.file === file ? kept.current.start : now.start,
      onTrust: () => latest.current.onTrust?.(),
      onEvent: (event) => latest.current.onEvent?.(event),
      onPointer: (move) => latest.current.onPointer?.(move),
      onKey: (key) => handOn(key),
      onOver: () => stir(),
      onState: (next) => {
        setState(next);
        latest.current.onState?.(next);
      },
    });
    setStage(made);
    setState(made.state);
    return () => {
      const { player, phase } = made.state;
      kept.current = phase === "live" && player ? { file, start: { at: { step: player.step, time: player.time, carried: player.carried }, play: player.playing } } : null;
      made.close();
      setStage(null);
      setState(IDLE);
    };
    // The rest of the props is read when it is needed (`latest`).
  }, [file, look, inputs, still, show, props.trusted === false]);
  useEffect(() => stage?.setCalm(calm), [stage, calm]);
  useLayoutEffect(() => {
    if (props.front !== undefined) stage?.setFront(props.front);
  }, [stage, props.front]);
  useImperativeHandle<Stage | null, Stage | null>(ref, () => stage, [stage]);
  useEffect(() => () => clearTimeout(quiet.current), []);

  /** The pointer moved: in full screen the row comes, and goes again when nothing moves for a while. */
  const stir = () => {
    setOver(true);
    clearTimeout(quiet.current);
    quiet.current = window.setTimeout(() => setOver(false), 2600);
  };
  /** A key pressed inside the picture is for this view or, in a show, for whoever holds it. */
  const handOn = (key: { key: string; shift: boolean }) => {
    const { onKey } = latest.current;
    if (onKey) onKey(key);
    else act(key.key);
  };
  const act = (key: string): boolean => {
    if (!stage) return false;
    if (key === " " || key === "k") stage.toggle();
    else if (key === "ArrowRight" || key === "PageDown") stage.next();
    else if (key === "ArrowLeft" || key === "PageUp") stage.back();
    else if (key === "Home") stage.restart();
    else if (key === "f" || key === "F") fill();
    else return false;
    return true;
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (show || bare || e.target !== wrap.current || e.ctrlKey || e.metaKey || e.altKey) return;
    if (act(e.key)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const fill = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen?.().catch(() => {});
  };

  const plain = useMemo(() => file && stillUrl(file, JSON.parse(look) as AnimationTheme), [file, look]);
  // Paper is white: a dark page has the still in light colours with it, which only a print shows (animation.css).
  const [lettered, setLettered] = useState<{ of: string; url: string; paper: string | null } | null>(null);
  useEffect(() => {
    if (!file || !plain) return;
    let gone = false;
    const colours = JSON.parse(look) as AnimationTheme;
    void Promise.all([stillWithFonts(file, colours), colours.dark ? stillWithFonts(file, LIGHT) : null]).then(([url, paper]) => !gone && setLettered({ of: plain, url, paper }));
    return () => {
      gone = true;
    };
  }, [file, look, plain]);

  if (!file) return <div className={`ka-broken ${className ?? ""}`}>This animation cannot be read.</div>;
  const { player } = state;
  const live = state.phase === "live";
  const { title, description } = file.settings;
  const step = player?.steps[player.step];
  return (
    <div
      ref={wrap}
      className={`ka ${className ?? ""}`}
      style={{ ...style, "--ka-ratio": file.width / file.height } as CSSProperties}
      role="group"
      aria-roledescription="animation"
      aria-label={title}
      aria-describedby={description ? about : undefined}
      tabIndex={bare || still ? undefined : 0}
      data-quiet={waits || undefined}
      data-over={over || undefined}
      data-phase={state.phase}
      onKeyDown={onKeyDown}
      onPointerMove={stir}
      onPointerLeave={() => setOver(false)}
    >
      {description && (
        <span id={about} className="ka-words">
          {description}
        </span>
      )}
      <div className="ka-picture" style={{ aspectRatio: `${file.width} / ${file.height}` }}>
        <img className="ka-still" src={lettered?.of === plain ? lettered?.url : plain!} alt="" draggable={false} hidden={live} />
        {lettered?.of === plain && lettered?.paper && <img className="ka-paper" src={lettered.paper} alt="" />}
        <div ref={holder} className="ka-holder" data-live={live || undefined} />
        {!bare && !still && !live && state.phase !== "waking" && (
          <button type="button" className="ka-start" onClick={() => stage?.play()} aria-label={`Play ${title}`}>
            <Icon name={state.phase === "failed" ? "again" : "play"} />
            {state.waits === "unknown" && <span>Play</span>}
            {state.waits === "stopped" && <span>Play again</span>}
          </button>
        )}
      </div>
      {!bare && !still && <AnimationRow state={state} stage={stage} title={title} onFill={fill} />}
      <span className="ka-words" aria-live="polite">
        {live && player && player.steps.length > 1 && step ? `Step ${player.step + 1} of ${player.steps.length}: ${step.name}` : ""}
      </span>
    </div>
  );
}

/** Where a moment is on the time line, and which moment a place on it is. */
const starts = (player: PlayerState): number[] => {
  let at = 0;
  return player.steps.map((s) => (at += s.seconds) - s.seconds);
};

/** The controls by themselves, for a place that puts them elsewhere than under the picture. Without `onFill` there is no full screen. */
export function AnimationRow({ state, stage, title, onFill }: { state: StageState | null; stage: Stage | null; title: string; onFill?: () => void }) {
  const player = state?.player ?? null;
  if (!state) return <div className="ka-row" aria-hidden="true" />;
  if (state.phase === "failed" && player?.fault) {
    const { message, line } = player.fault;
    return (
      <p className="ka-fault" role="status">
        This animation stopped. {message}
        {line ? ` (line ${line})` : ""}
      </p>
    );
  }
  if (state.waits === "stopped") return <p className="ka-fault">The app stopped answering while this animation was running, so it waits for you.</p>;
  if (!player || state.phase !== "live" || !stage) return <div className="ka-row" aria-hidden="true" />;
  const { steps, step, time, playing, endless } = player;
  const from = starts(player);
  const total = steps.reduce((sum, s) => sum + s.seconds, 0);
  const now = Math.min(total, from[step]! + Math.min(time, steps[step]!.seconds));
  const more = steps.length > 1;
  const seek = (value: number) => {
    let at = from.length - 1;
    while (at > 0 && from[at]! > value + 1e-6) at--;
    stage.goTo(at, value - from[at]!, { play: false });
  };
  const ended = !playing && !endless && step === steps.length - 1 && player.resting;
  return (
    <div className="ka-row" role="toolbar" aria-label={`Controls for ${title}`}>
      <button type="button" onClick={() => stage.toggle()} aria-label={playing ? "Pause" : ended ? "Play again" : "Play"}>
        <Icon name={playing ? "pause" : ended ? "again" : "play"} />
      </button>
      {!ended && (
        <button type="button" onClick={() => stage.restart()} aria-label="Start again">
          <Icon name="again" />
        </button>
      )}
      {more && (
        <>
          <button type="button" onClick={() => stage.back()} disabled={step === 0} aria-label="Step back">
            <Icon name="back" />
          </button>
          <button type="button" onClick={() => stage.next()} disabled={step >= steps.length - 1} aria-label="Next step">
            <Icon name="next" />
          </button>
        </>
      )}
      {total > 0 && (!endless || more) ? (
        <div className="ka-line">
          <input
            type="range"
            min={0}
            max={total}
            step={0.01}
            value={now}
            onChange={(e) => seek(Number(e.target.value))}
            onKeyDown={(e) => {
              // A step of the arrow keys is a tenth of a second, not a hundredth.
              const by = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key];
              if (by === undefined) return;
              e.preventDefault();
              seek(Math.min(total, Math.max(0, now + by)));
            }}
            aria-label="Time"
            aria-valuetext={`${more ? `Step ${step + 1} of ${steps.length}, ` : ""}${now.toFixed(1)} of ${total.toFixed(1)} seconds`}
            style={{ "--ka-part": `${(now / total) * 100}%` } as CSSProperties}
          />
          {from.slice(1).map((at, i) => (
            <i key={i} style={{ left: `${(at / total) * 100}%` }} />
          ))}
        </div>
      ) : (
        <span className="ka-line" />
      )}
      {more && (
        <span className="ka-count">
          {step + 1} of {steps.length}
        </span>
      )}
      {onFill && (
        <button type="button" onClick={onFill} aria-label="Full screen">
          <Icon name="full" />
        </button>
      )}
    </div>
  );
}
