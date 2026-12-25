// The keys of the presenter's window. They drive the show: next and back, the black and the white screen, going to a slide by its
// number, ending the show, and the timer. What each key means is the show's own table (runtime/keys.js), so a key does the same in
// whichever window is in front. (The notes' size is the view's own and is passed in; the pen's keys are the ink's.)

import { useEffect, useRef, useState } from "react";

import { type Direction, type Plan, type Position, firstPosition, hasBackups, lastPosition, move, slideNearest } from "./plan.ts";
import { typingIn } from "./runtime/dom.js";
import { type Figure, type KeyAction, type KeyPress, type MoveAction, actionOf, isMove, showsAgain } from "./runtime/keys.js";

const WAYS: Record<MoveAction, Direction | "first" | "last"> = { next: "right", back: "left", down: "down", up: "up", first: "first", last: "last" };

/** The move a key of the talk stands for, or null when it is none. */
export function moveOfKey(event: KeyPress): Direction | "first" | "last" | null {
  const action = actionOf(event);
  return isMove(action) ? WAYS[action] : null;
}

export function target(plan: Plan, from: Position, key: Direction | "first" | "last"): Position {
  if (key === "first") return firstPosition();
  if (key === "last") return lastPosition(plan);
  // Up and down are for backup slides; in a deck without any they step like right and left.
  return move(plan, from, key);
}

export interface PresenterKeys {
  plan: Plan;
  position: Position;
  /** The black screen is up on the audience's screen. */
  paused: boolean;
  /** The white screen is up there. */
  white?: boolean;
  /** Asks for a position, and for the black screen up (true) or for the slide back from under a black or a white one (false). */
  onGo(position: Position, paused?: boolean): void;
  /** Asked before a move: true when it was only for the end of the show, which comes after the last step. */
  onPast?: ((key: Direction | "first" | "last") => boolean) | undefined;
  /** W: the white screen, up or down. */
  onWhite?: ((on: boolean) => void) | undefined;
  /** F: the audience's window full screen, or not. */
  onFullscreen?: (() => void) | undefined;
  /** ?: the list of the keys. */
  onKeys?: (() => void) | undefined;
  /** Escape, with nothing typed: the show is asked to end. */
  onEnd?: (() => void) | undefined;
  /** Plus or minus, also with Ctrl, and Ctrl and zero. */
  onResize(by: number | "reset"): void;
  onToggleTimer(): void;
  onResetTimer(): void;
  /** Shift R: the slide's animations begin again, in both windows. Left out in a deck that has none. */
  onAgain?: (() => void) | undefined;
  /** Escape, before it arms the end of the show: returns true when it put something away (a pen that was in hand). */
  onEscape?: (() => boolean) | undefined;
  /**
   * Something is open over the view (every slide in a grid, the list of keys): Escape, Enter, Space and the arrows are its own, also under
   * a black screen, so that nothing moves in front of the audience while the presenter looks for a slide.
   */
  open?: boolean;
  /** O or G: every slide in a grid, to pick one. */
  onOverview?: (() => void) | undefined;
  /** Z: a part of the slide larger, or the whole of it again. */
  onMagnify?: (() => void) | undefined;
  /** D: the notes scroll by themselves, or stop. */
  onScrolling?: (() => void) | undefined;
  /** Q: a line for a question from the audience. */
  onQuestion?: (() => void) | undefined;
}

/** Ctrl and these: the size of the notes. */
const SIZES: Partial<Record<string, number | "reset">> = { "+": 1, "=": 1, "-": -1, _: -1, "0": "reset" };

/** The way a key takes the talk. In a deck without backup slides the arrows down and up are just as good as right and left. */
function wayOf(plan: Plan, action: MoveAction): Direction | "first" | "last" {
  const way = WAYS[action];
  if (hasBackups(plan)) return way;
  return way === "down" ? "right" : way === "up" ? "left" : way;
}

/** A button reached with Tab, which shows the ring: Space and Enter press it. One that was clicked keeps the focus unseen, and there Space is the talk's. */
const onButton = (event: KeyboardEvent): boolean =>
  (event.key === " " || event.key === "Enter") && event.target instanceof HTMLElement && event.target.matches("button:focus-visible, a[href]:focus-visible, summary:focus-visible");

/** How long a number typed for a slide waits for Enter. */
const NUMBER_WAIT = 4000;

/** How long after a first Escape a second one ends the show. */
export const END_CONFIRM_MS = 2000;

/**
 * Listens for the keys; returns the number typed so far (for a line that says it), and whether a first Escape is waiting for a
 * second (the show ends on the second press within `END_CONFIRM_MS`, so one stray press does not end a talk in front of people).
 */
export function usePresenterKeys(asked: PresenterKeys): { typed: string; endArmed: boolean } {
  const [typed, setTyped] = useState("");
  const [endArmed, setEndArmed] = useState(false);
  const armedNow = useRef(false);
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typedNow = useRef("");
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const arm = (on: boolean): void => {
    armedNow.current = on;
    setEndArmed(on);
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = on ? setTimeout(() => arm(false), END_CONFIRM_MS) : null;
  };
  const armLatest = useRef(arm);
  armLatest.current = arm;

  const set = (next: string): void => {
    typedNow.current = next;
    setTyped(next);
    if (clearTimer.current) clearTimeout(clearTimer.current);
    clearTimer.current = next === "" ? null : setTimeout(() => set(""), NUMBER_WAIT);
  };
  const latest = useRef(set);
  latest.current = set;

  useEffect(
    () => () => {
      if (clearTimer.current) clearTimeout(clearTimer.current);
      if (armTimer.current) clearTimeout(armTimer.current);
    },
    [],
  );

  // Read when a key comes, so the window listens once.
  const now = useRef(asked);
  now.current = asked;

  useEffect(() => {
    const escape = (): void => {
      const { onEscape, onEnd } = now.current;
      if (typedNow.current !== "") latest.current("");
      else if (onEscape?.() || !onEnd) return;
      else if (armedNow.current) {
        armLatest.current(false);
        onEnd();
      } else armLatest.current(true);
    };
    /** Does what the key asks for; returns false for a key that does nothing here. */
    const act = (action: KeyAction | Figure): boolean => {
      const { plan, position, paused, white = false, ...ask } = now.current;
      const called = (run: (() => void) | undefined): boolean => {
        run?.();
        return run !== undefined;
      };
      if (isMove(action)) {
        const way = wayOf(plan, action);
        return called(() => {
          if (!ask.onPast?.(way)) ask.onGo(target(plan, position, way));
        });
      }
      switch (action) {
        case "leave":
          return called(escape);
        case "black":
          return called(() => ask.onGo(position, !paused));
        case "white":
          return called(ask.onWhite && (() => ask.onWhite?.(!white)));
        case "overview":
          return called(ask.onOverview);
        case "fullscreen":
          return called(ask.onFullscreen);
        case "keys":
          return called(ask.onKeys);
        case "magnify":
          return called(ask.onMagnify);
        case "scroll":
          return called(ask.onScrolling);
        case "question":
          return called(ask.onQuestion);
        case "larger":
          return called(() => ask.onResize(1));
        case "smaller":
          return called(() => ask.onResize(-1));
        case "timer":
          return called(ask.onToggleTimer);
        case "restart":
          return called(ask.onResetTimer);
        // Without animations it is the R it always was.
        case "again":
          return called(ask.onAgain ?? ask.onResetTimer);
        case "go": {
          if (typedNow.current === "") return false;
          // A slide asked for by its number is shown, also from under a black or a white screen.
          const at = slideNearest(plan, Number(typedNow.current));
          latest.current("");
          if (at) ask.onGo(at, false);
          // The slide is chosen, so what was open to choose one is put away.
          if (ask.open) ask.onEscape?.();
          return true;
        }
        default:
          if (!/^[0-9]$/.test(action)) return false;
          latest.current((typedNow.current + action).slice(0, 4));
          return true;
      }
    };

    // The key that brought the slide back does nothing more until it is let go.
    let woke = "";
    const keys = (event: KeyboardEvent): void => {
      const { position, paused, white = false, open = false, onGo, onResize } = now.current;
      const size = event.ctrlKey || event.metaKey ? SIZES[event.key] : undefined;
      if (size !== undefined) {
        event.preventDefault();
        onResize(size);
        return;
      }
      const action = actionOf(event);
      // A key that loads the page again would lose the talk's place here for a moment, and is never meant.
      if (action === "reload") return event.preventDefault();
      if (action !== "leave" && typingIn(event.target)) return;
      if (open && (action === null || isMove(action))) return;
      if (onButton(event) && typedNow.current === "") return;
      const place = event.code || event.key;
      if (event.repeat && place === woke) return event.preventDefault();
      woke = "";
      // Under a black or a white screen any key that is not this window's own brings the slide back first, and does nothing else that time. The
      // grid and what is typed are this window's own, so a slide can be chosen while the screen is empty.
      const own = action === "overview" || (action === "go" && (open || typedNow.current !== "")) || (action === "leave" && open);
      if ((paused || white) && showsAgain(event, action, true) && !own) {
        event.preventDefault();
        woke = place;
        onGo(position, false);
        return;
      }
      if (action === null) return;
      // A key held down goes on through the slides, and does everything else once.
      if (event.repeat && !isMove(action) && action !== "larger" && action !== "smaller") return action === "go" ? undefined : event.preventDefault();
      if (act(action)) event.preventDefault();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  return { typed, endArmed };
}
