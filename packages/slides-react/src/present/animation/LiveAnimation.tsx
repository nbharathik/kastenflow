// An animation alive on a slide of the show or of the presenter's window. The slide's steps drive it; what a person does inside goes to the
// other window; a key it has no use for goes to the show. Loaded with the first animation that comes near.

import { type AnimationFile, AnimationView, type Stage, type StageState, cleanEvent, follow, lead, readAnimation, useCalm } from "@kasten-slides/animation";
import { type JSX, useEffect, useMemo, useRef, useState } from "react";

import { lookOf } from "../../animation/look.ts";
import { type Playable, playableOf } from "../../animation/playable.ts";
import { animationOf } from "../../animation/use.ts";
import type { OpenedAnimation } from "../../editor/animation-host.ts";
import type { LivePictureProps } from "../../render/live-picture.ts";
import { mediaKey } from "../media.ts";
import type { AnimationChannel, Stand } from "./channel.ts";
import type { SlideLife } from "./life.ts";
import { type Goal, arrival, click, holds, showsAt } from "./moments.ts";
import "../../animation/living.css";
import "./live-animation.css";

/** How long the presenter's window waits to hear where the show stands, and how long after a touch the place is noted. */
const WHERE_MS = 300;
const NOTE_MS = 200;

export interface LiveAnimationProps extends LivePictureProps {
  life: SlideLife;
  /** Whether the living one stands in its place; false when its still is all there is for now. */
  onThere(there: boolean): void;
}

/** The file as the show has it now, read; null when there is none, undefined while it is on its way. */
function useOpened(channel: AnimationChannel, path: string): { opened: OpenedAnimation; file: AnimationFile } | null | undefined {
  const [opened, setOpened] = useState<OpenedAnimation | null | undefined>(undefined);
  useEffect(() => {
    let gone = false;
    setOpened(undefined);
    void channel.open(path).then((file) => !gone && setOpened(file));
    const stop = channel.subscribe((word) => word.kind === "file" && word.path === path && setOpened(word.file));
    return () => {
      gone = true;
      stop();
    };
  }, [channel, path]);
  return useMemo(() => {
    if (!opened) return opened;
    try {
      return { opened, file: readAnimation(opened.text) };
    } catch {
      return null;
    }
  }, [opened]);
}

export function LiveAnimation({ element, theme, paper, life, onThere }: LiveAnimationProps): JSX.Element | null {
  const { channel, slideId } = life;
  const key = mediaKey(slideId, element.id);
  const found = useOpened(channel, element.src);
  const never = animationOf(element).start === "never";
  const [pressed, setPressed] = useState(() => channel.pressed.has(key));
  useEffect(() => channel.subscribe((word) => word.kind === "play" && word.key === key && setPressed(true)), [channel, key]);
  const known = found?.opened.known === true || pressed;
  const plays = known && (!never || pressed);
  const title = found?.file.settings.title ?? "";

  // The presenter's window comes to an animation that may be under way: it asks where the show stands before it begins.
  const [joined, setJoined] = useState(channel.leads);
  useEffect(() => {
    if (joined) return;
    const timer = setTimeout(() => setJoined(true), WHERE_MS);
    const stop = channel.subscribe((word) => {
      if (word.kind !== "stands" || word.key !== key) return;
      if (word.stand.at) channel.places.set(key, { ...word.stand, slideStep: word.step });
      setJoined(true);
    });
    channel.send({ kind: "where", key });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [channel, key, joined]);

  const { live } = life;
  useEffect(() => {
    if (found === null || (found && !plays)) onThere(false);
    if (!live || !channel.leads) return;
    if (found === null) channel.trouble(key, `The animation “${element.alt || element.src.split("/").at(-1)}” cannot be opened. The slide shows its picture.`);
    else if (found && !known && !never) channel.trouble(key, `The animation “${title}” has not been played on this computer yet, so it waits for a press on Play.`);
  }, [found, plays, known, never, live, channel, key, onThere, element.alt, element.src, title]);

  if (!found) return null;
  const press = (): void => {
    channel.pressed.add(key);
    setPressed(true);
    channel.send({ kind: "play", key });
  };
  if (!plays) return live ? <PlayButton title={title} onPress={press} /> : null;
  return joined ? <Playing element={element} theme={theme} paper={paper} life={life} name={key} file={found.file} opened={found.opened} pressed={pressed} onThere={onThere} /> : null;
}

function PlayButton({ title, onPress }: { title: string; onPress(): void }): JSX.Element {
  return (
    <button type="button" className="ks-animation-play" aria-label={`Play ${title}`} onClick={onPress}>
      <span aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8 5.2v13.6L19 12z" />
        </svg>
      </span>
    </button>
  );
}

interface PlayingProps extends LiveAnimationProps {
  name: string;
  file: AnimationFile;
  opened: OpenedAnimation;
  /** Somebody pressed Play on it: it begins at once, wherever the slide is. */
  pressed: boolean;
}

function Playing({ element, theme, paper, life, name, file: whole, opened, pressed, onThere }: PlayingProps): JSX.Element {
  const { channel, live, slideId, step } = life;
  const calm = useCalm();
  const [stage, setStage] = useState<Stage | null>(null);
  const [state, setState] = useState<Pick<StageState, "phase" | "waits">>({ phase: "still", waits: null });
  // An edit of the deck makes new objects of the same words: they are not a new animation.
  const use = JSON.stringify(animationOf(element));
  const { file, inputs }: Playable = useMemo(() => playableOf(element, whole, opened.inputs), [use, whole, opened.inputs]);
  const colours = useMemo(() => lookOf(theme, paper), [theme, paper]);

  const now = useRef({ element, file, step, live, calm });
  now.current = { element, file, step, live, calm };
  const box = useRef<HTMLDivElement>(null);
  /** The slide's step it was last taken to; null while the slide is not on the screen. */
  const taken = useRef<number | null>(null);
  const fresh = useRef(pressed && !channel.places.has(name));
  const events = useRef<unknown[] | undefined>(channel.places.get(name)?.events);
  const stands = useRef<StageState["player"]>(null);
  const noting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [start] = useState((): Stand => {
    const place = channel.places.get(name);
    if (place?.slideStep === step && place.at) return { at: place.at, play: false, ...(place.events ? { events: place.events.map(cleanEvent).filter((event) => event !== null) } : {}) };
    const { step: at, time } = arrival(element, file, step, { endless: false, calm });
    return { at: { step: at, time }, play: false };
  });

  const goTo = (to: Goal): void => stage?.goTo(to.step, to.time, { play: to.play, end: to.end });
  const how = () => ({ endless: stands.current?.endless === true, calm });
  const alive = state.phase === "live";

  useEffect(() => {
    if (state.phase === "live") onThere(true);
    else if (state.phase === "failed" || state.waits) onThere(false);
  }, [state.phase, state.waits, onThere]);

  /** Keeps where it is, for when the slide comes back. */
  const note = (slideStep: number, play: boolean): void => {
    const { current } = stands;
    if (!current) return;
    const { step: at, time, carried } = current;
    channel.places.set(name, { slideStep, at: { step: at, time, ...(carried === undefined ? {} : { carried }) }, play, ...(events.current ? { events: events.current } : {}) });
  };

  // The slide's steps drive it.
  useEffect(() => {
    if (!stage) return;
    if (!live) {
      if (taken.current === null) return;
      const [was, playing] = [taken.current, stands.current?.playing === true];
      taken.current = null;
      note(was, playing);
      stage.pause();
      return;
    }
    if (!alive) {
      // It had to make room for others, or was never built: it is wanted now.
      if (state.phase !== "still" || state.waits) return;
      const { current } = stands;
      if (current) stage.goTo(current.step, current.time, { play: current.playing, carried: current.carried ?? 0 });
      else goTo({ ...arrival(element, file, step, how()), play: false });
      return;
    }
    const was = taken.current;
    taken.current = step;
    if (was === step) return;
    if (was === null) {
      const place = channel.places.get(name);
      if (place?.at && place.slideStep === step) stage.goTo(place.at.step, place.at.time, { play: place.play === true && !calm, carried: place.at.carried ?? 0, keep: true });
      else goTo(arrival(element, file, step, { ...how(), fresh: fresh.current }));
      fresh.current = false;
      return;
    }
    const goal = click(element, file, was, step, how());
    if (!goal) return;
    // `next` lets what swings go on swinging.
    if (goal.play && !goal.end && goal.step > 0 && stands.current?.step === goal.step - 1) stage.next();
    else goTo(goal);
  }, [stage, alive, state.phase, state.waits, live, step, calm]);

  // The place is kept when the drawing goes away altogether, too.
  const leave = useRef(() => {});
  leave.current = () => {
    if (taken.current !== null) note(taken.current, stands.current?.playing === true);
  };
  useEffect(
    () => () => {
      clearTimeout(noting.current);
      leave.current();
    },
    [],
  );

  // What the other window says, and Start again.
  useEffect(
    () =>
      channel.subscribe((word) => {
        if (!stage) return;
        const { live: on, step: at } = now.current;
        if (word.kind === "again" && word.slide === slideId && on) {
          events.current = undefined;
          channel.places.delete(name);
          stage.restart();
          const shows = showsAt(now.current.element, at);
          const to = arrival(now.current.element, now.current.file, at, { endless: stands.current?.endless === true, calm: now.current.calm, fresh: true });
          // The restart begins at the first step; any other place is gone to from there.
          if (shows.kind === "waits" || to.step > 0 || to.end) stage.goTo(to.step, to.time, { play: to.play, end: to.end });
        } else if (word.kind === "where" && word.key === name && channel.leads) {
          const answer = (stand: Stand): void => channel.send({ kind: "stands", key: name, step: at, stand });
          if (!on || stage.state.phase !== "live") answer({});
          else stage.snapshot().then(answer, () => answer({}));
        } else if (word.kind === "told" && word.key === name && on) {
          // Only the show says where it is, and only for the step this window is at too: a word that crossed with a click is late.
          if (word.told.kind === "at" && (channel.leads || word.step !== at)) return;
          follow(stage, word.told);
        }
      }),
    [stage, channel, name, slideId],
  );

  /** After a touch, what was done is asked for once the hand rests. */
  const touched = (): void => {
    clearTimeout(noting.current);
    noting.current = setTimeout(() => {
      stage?.snapshot().then(
        (stand) => void (events.current = stand.events),
        // It ended meanwhile: what was known before stands.
        () => {},
      );
    }, NOTE_MS);
  };
  const tell = useMemo(() => lead((told) => now.current.live && channel.send({ kind: "told", key: name, step: now.current.step, told })), [channel, name]);

  const onState = (next: StageState): void => {
    if (next.player && next.phase === "live") stands.current = next.player;
    setState((old) => (old.phase === next.phase && old.waits === next.waits ? old : { phase: next.phase, waits: next.waits }));
    if (channel.leads && taken.current !== null) tell.onState(next);
    if (!channel.leads) return;
    if (next.phase === "failed") channel.trouble(name, `The animation “${file.settings.title}” stopped, and the slide shows its picture. ${next.player?.fault?.message ?? ""}`.trim());
    else if (next.waits === "stopped") channel.trouble(name, `The animation “${file.settings.title}” was running when the app last stopped answering, so it waits for a press on Play.`);
  };
  const press = (): void => {
    channel.send({ kind: "play", key: name });
    stage?.play();
  };

  return (
    <div ref={box} style={{ display: "contents" }}>
      <AnimationView
        ref={setStage}
        file={file}
        inputs={inputs}
        theme={colours}
        trusted
        show={holds(element)}
        bare
        front={live}
        start={start as NonNullable<Parameters<typeof AnimationView>[0]["start"]>}
        onState={onState}
        onEvent={(event) => {
          touched();
          tell.onEvent(event);
        }}
        onPointer={tell.onPointer}
        // A key pressed inside is the show's, as if it had been pressed on the slide.
        onKey={({ key, shift }) => box.current?.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey: shift, bubbles: true, cancelable: true }))}
      />
      {live && state.waits ? <PlayButton title={file.settings.title} onPress={press} /> : null}
    </div>
  );
}
