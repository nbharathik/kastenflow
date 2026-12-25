// The animation that plays in its place on the canvas: the living thing in the picture's own box, and a small bar of controls under it.
// The pointer and the keys are the animation's until Esc, Done, or a press beside it.

import { type AnimationFile, AnimationRow, AnimationView, type PlayerOptions, readAnimation, type Stage, type StageState } from "@kasten-slides/animation";
import { type CSSProperties, type JSX, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { lookOf } from "../../../animation/look.ts";
import { playableOf } from "../../../animation/playable.ts";
import { animationOf } from "../../../animation/use.ts";
import type { LivePictureProps } from "../../../render/live-picture.ts";
import type { OpenedAnimation } from "../../animation-host.ts";
import type { EditorSession } from "../../session/session.ts";
import { TextButton } from "../../ui/Button.tsx";
import { stopHere, tellMoment, usePlaying } from "../show-step.ts";
import "../../../animation/living.css";
import "./playing.css";

type Opened = OpenedAnimation & { file: AnimationFile };

/** The file at `path`, read again when it or a file it reads changes. */
function useOpened(session: EditorSession, path: string): { opened: Opened | null; allow: () => void } {
  const { host } = session;
  const [opened, setOpened] = useState<Opened | null>(null);
  useEffect(() => {
    const { animations } = host;
    if (!animations) return;
    let turn = 0;
    let uses = new Set([path]);
    const load = async (first: boolean): Promise<void> => {
      const mine = ++turn;
      try {
        const found = await animations.open(path);
        const file = readAnimation(found.text);
        if (mine !== turn) return;
        uses = new Set([path, ...(file.settings.inputs ?? []).flatMap((input) => input.asset ?? [])]);
        setOpened({ ...found, file });
      } catch (error) {
        if (mine !== turn) return;
        // A file that is being written may not read for a moment: what plays goes on.
        if (!first) return;
        stopHere();
        host.notify?.(error instanceof Error ? error.message : "This animation cannot be read.", "failed");
      }
    };
    void load(true);
    const stop = animations.watch?.((paths) => paths.some((changed) => uses.has(changed)) && void load(false));
    return () => {
      turn = -1;
      stop?.();
    };
  }, [host, path]);
  const allow = useCallback(() => {
    if (!opened) return;
    setOpened({ ...opened, known: true });
    // Not kept: it is asked again next time.
    host.animations?.allow(path, opened.hash).catch(() => {});
  }, [host, path, opened]);
  return { opened, allow };
}

export function PlayingPicture({ element, theme, paper, session }: LivePictureProps & { session: EditorSession }): JSX.Element | null {
  const asked = usePlaying();
  return asked?.elementId === element.id ? <Playing element={element} theme={theme} paper={paper} session={session} /> : null;
}

function Playing({ element, theme, paper, session }: LivePictureProps & { session: EditorSession }): JSX.Element {
  const asked = usePlaying();
  const { opened, allow } = useOpened(session, element.src);
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<StageState | null>(null);
  const [page, setPage] = useState<HTMLElement | null>(null);
  // A drag of the picture is a new element with the same behaviour, and the same stage.
  const { values, loop } = animationOf(element);
  const use = JSON.stringify([values, loop]);
  const playable = useMemo(() => opened && playableOf(element, opened.file, opened.inputs), [opened, use]);
  const look = useMemo(() => lookOf(theme, paper), [theme, paper]);
  const live = state?.phase === "live";

  useLayoutEffect(() => setPage(box.current?.closest<HTMLElement>(".ks-page") ?? null), []);

  // What was asked for is done once, by the first stage that can: a stage made again (another value, other colours) goes on where it was.
  const last = useRef<PlayerOptions["start"]>(undefined);
  const done = useRef<unknown>(null);
  const unknown = state?.waits === "unknown";
  useEffect(() => {
    if (!stage || !asked || unknown || done.current === asked) return;
    done.current = asked;
    if (asked.step === undefined) stage.play();
    else stage.goTo(asked.step, 0, { end: true });
  }, [stage, asked, unknown]);

  // The still under it would show through; it steps aside only once there is something to see.
  useLayoutEffect(() => {
    const picture = box.current?.closest(".ks-image");
    if (!live || !picture) return;
    picture.setAttribute("data-live", "");
    return () => picture.removeAttribute("data-live");
  }, [live]);

  // The canvas holds the keyboard for it (see `onKey`): the bar with the Play button that was pressed is gone. Tab goes on into the picture,
  // to what can be changed there. Somebody at work in a panel keeps the focus.
  useEffect(() => {
    const at = document.activeElement;
    if (at === null || at === document.body) box.current?.closest<HTMLElement>(".ks-stage")?.focus({ preventScroll: true });
  }, []);

  const end = useCallback(() => {
    const canvas = box.current?.closest<HTMLElement>(".ks-stage");
    stopHere(element.id);
    canvas?.focus({ preventScroll: true });
  }, [element.id]);

  /** The keys of an animation, wherever it is shown. Answers whether the key was one. */
  const act = useCallback(
    (key: string): boolean => {
      if (key === "Escape") end();
      else if (!stage) return false;
      else if (key === " " || key === "k" || key === "K") stage.toggle();
      else if (key === "ArrowRight" || key === "PageDown") stage.next();
      else if (key === "ArrowLeft" || key === "PageUp") stage.back();
      else if (key === "Home") stage.restart();
      else return false;
      return true;
    },
    [stage, end],
  );

  // After a press inside, the animation gives the keyboard back to the canvas: the keys are still its own while it plays, and none may
  // reach the slide's (Delete would take the picture away). A press beside it ends the playing and does what it does.
  useEffect(() => {
    const canvas = box.current?.closest<HTMLElement>(".ks-stage");
    if (!canvas) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as Element | null;
      if (event.key === "Escape" ? target !== document.body && !canvas.contains(target) : target !== canvas) return;
      const chord = event.ctrlKey || event.metaKey || event.altKey;
      if (chord || event.key === "Tab" || /^F\d/.test(event.key)) return;
      act(event.key);
      event.preventDefault();
      event.stopPropagation();
    };
    const onPress = (event: globalThis.PointerEvent) => {
      const target = event.target as Element;
      if (!canvas.contains(target) || box.current?.contains(target) || target.closest(".ks-play-bar")) return;
      stopHere(element.id);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPress, true);
    };
  }, [act, element.id]);

  const onState = useCallback(
    (next: StageState) => {
      setState(next);
      if (next.phase !== "live" || !next.player) return;
      const { step, time, carried, playing } = next.player;
      const at = { step, time, ...(carried === undefined ? {} : { carried }) };
      last.current = { at, play: playing };
      tellMoment(element.id, at);
    },
    [element.id],
  );
  const still = (event: { stopPropagation(): void }) => event.stopPropagation();
  return (
    <div ref={box} className="ks-playing" onPointerDown={still} onDoubleClick={still} onContextMenu={still}>
      {opened && playable ? <AnimationView ref={setStage} file={playable.file} inputs={playable.inputs} start={last.current} theme={look} trusted={opened.known} onTrust={allow} bare front auto={false} onState={onState} onKey={({ key }) => void act(key)} /> : null}
      {page ? createPortal(<Bar session={session} element={element} stage={stage} state={state} title={opened?.file.settings.title ?? "the animation"} onEnd={end} />, page) : null}
    </div>
  );
}

/** The controls: under the picture, over it when there is no room under it, and else in its lower edge. */
function Bar({ session, element, stage, state, title, onEnd }: { session: EditorSession; element: LivePictureProps["element"]; stage: Stage | null; state: StageState | null; title: string; onEnd(): void }): JSX.Element | null {
  const place = session.elements.boxOf(element);
  if (!place) return null;
  const { w, h } = session.deck.size;
  const [top, bottom] = [place.y / h, (place.y + place.h) / h];
  const side = bottom < 0.9 ? "under" : top > 0.1 ? "over" : "inside";
  const at = { left: `${((place.x + place.w / 2) / w) * 100}%`, top: `${Math.min(side === "over" ? top : bottom, 1) * 100}%`, "--ks-play-width": `${(place.w / w) * 100}%` } as CSSProperties;
  return (
    <div className="ks-play-bar ka" data-side={side} data-selbar="" data-over="" style={at}>
      {state?.waits === "unknown" ? (
        <>
          <span className="ks-play-says">This program has not run on this computer yet.</span>
          <TextButton primary onClick={() => stage?.play()}>
            Play
          </TextButton>
        </>
      ) : (
        <AnimationRow state={state} stage={stage} title={title} />
      )}
      <TextButton onClick={onEnd}>Done</TextButton>
    </div>
  );
}
