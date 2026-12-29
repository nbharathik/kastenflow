// The life of one animation on a page: a still until it is wanted, then the living thing in the same place. It stops while it is out
// of sight, only a few live at once, and one that is put to sleep wakes at the moment it was left. Nothing here knows of React.

import type { AnimationFile } from "./file";
import { type AnimationEvent, type Answer, createPlayer, type Moment, type Player, type PlayerOptions, type PlayerState, type Want } from "./player";
import type { AnimationTheme } from "./theme";
import { forgive, wasRunning } from "./watch";

export interface StageState {
  /** `still`: only the picture. `waking`: being built. `live`: it can be played. `failed`: the picture stays, with the reason. */
  phase: "still" | "waking" | "live" | "failed";
  /** Why it waits for a click: nobody has allowed this program yet, or it was running when the app last stopped answering. */
  waits: "unknown" | "stopped" | null;
  player: PlayerState | null;
}

export interface StageOptions {
  holder: HTMLElement;
  file: AnimationFile;
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  /** Whether this program may start by itself. One nobody has allowed waits for a click. */
  trusted?: boolean;
  /** A person started a program that was not trusted. */
  onTrust?: () => void;
  /** Starts by itself when it comes into sight; what the file says when left out. */
  auto?: boolean;
  /** Waits at the end of each step for `next`: a show. A page plays through. */
  hold?: boolean;
  /** Motion is not wanted: nothing starts by itself, and a step is shown at its end. */
  calm?: boolean;
  start?: PlayerOptions["start"];
  /** A show: true for what stands on the screen, which goes before all others; false for what is only got ready behind it. */
  front?: boolean;
  onState?: (state: StageState) => void;
  onEvent?: PlayerOptions["onEvent"];
  onPointer?: PlayerOptions["onPointer"];
  onKey?: PlayerOptions["onKey"];
  onOver?: PlayerOptions["onOver"];
}

export interface Stage {
  readonly state: StageState;
  /** A person asks for it: this also allows a program that waited. */
  play(): void;
  pause(): void;
  toggle(): void;
  restart(): void;
  /** The next step; false when there is none, so a deck can go on to its next slide. */
  next(): boolean;
  /** The step before, as it stands at its end; false at the first. */
  back(): boolean;
  goTo(step: number, time?: number, options?: { play?: boolean; carried?: number; end?: boolean; keep?: boolean }): void;
  send(event: AnimationEvent): void;
  pointer: Player["pointer"];
  ask(want: Want[]): Promise<Answer>;
  /** Everything another window needs to stand at the same place. */
  snapshot(): Promise<NonNullable<PlayerOptions["start"]>>;
  setCalm(calm: boolean): void;
  setFront(front: boolean): void;
  close(): void;
}

/** So many run at once on a page. One that a person starts takes the place of the one longest out of sight; one that would start by
 * itself takes no place from any that can be seen, and waits for a click. */
export const MOST_LIVE = 4;
interface Living {
  front: boolean;
  seen: boolean;
  since: number;
  sleep(): void;
}
const living = new Set<Living>();
function makeRoom(asked: boolean): boolean {
  while (living.size >= MOST_LIVE) {
    const oldest = [...living].sort((a, b) => Number(a.front) - Number(b.front) || Number(a.seen) - Number(b.seen) || a.since - b.since)[0]!;
    if (oldest.seen && !asked) return false;
    living.delete(oldest);
    oldest.sleep();
  }
  return true;
}

export function createStage(options: StageOptions): Stage {
  const { holder, file } = options;
  let state: StageState = { phase: "still", waits: options.trusted === false ? "unknown" : null, player: null };
  let player: Player | null = null;
  let calm = options.calm === true;
  let closed = false;
  let seen = true;
  /** What to do when it is built, or comes back into sight. */
  let wantsPlay = false;
  let left: PlayerOptions["start"] = options.start;
  const auto = options.auto ?? file.settings.start !== "click";
  const change = (part: Partial<StageState>): void => {
    state = { ...state, ...part };
    if (!closed) options.onState?.(state);
  };

  const mark: Living = {
    front: options.front === true,
    seen: true,
    since: 0,
    sleep: () => {
      const asleep = player;
      if (!asleep) return;
      const { step, time, carried, playing } = asleep.state;
      wantsPlay = playing;
      left = { at: { step, time, carried }, play: playing };
      const gone = () => {
        asleep.close();
        if (player === asleep) {
          player = null;
          change({ phase: "still", player: null });
        }
      };
      asleep
        .ask(["state"])
        .then(({ events }) => (left = { ...left, events }))
        .catch(() => {})
        .finally(gone);
    },
  };

  const wake = (asked = true): boolean => {
    if (player || closed) return true;
    if (!makeRoom(asked)) return false;
    mark.since = performance.now();
    living.add(mark);
    change({ phase: "waking" });
    const start = left;
    player = createPlayer({
      holder,
      file,
      inputs: options.inputs,
      theme: options.theme,
      hold: options.hold,
      start: { ...start, play: start?.play ?? false },
      onEvent: options.onEvent,
      onPointer: options.onPointer,
      onKey: options.onKey,
      onOver: options.onOver,
      onState: (now) => {
        if (now.phase === "failed") {
          living.delete(mark);
          player = null;
          change({ phase: "failed", player: now });
          return;
        }
        if (now.phase !== "ready") return;
        const first = state.phase !== "live";
        change({ phase: "live", player: now });
        if (!first) return;
        left = undefined;
        if (calm && !wantsPlay && !start?.at) {
          // Without motion the first thing seen is the end of the first step.
          player?.goTo(0, 0, { end: true });
        } else if (wantsPlay && seen) player?.play();
      },
    });
    return true;
  };
  /** Runs `then` with a living player, waking it first. */
  const withLife = (then: (player: Player) => void): void => {
    if (state.phase === "live" && player) then(player);
    else if (state.phase !== "waking") {
      if (state.phase === "failed") change({ phase: "still", player: null });
      wake();
    }
  };
  const allow = (): void => {
    if (!state.waits) return;
    if (state.waits === "unknown") options.onTrust?.();
    void forgive(file.code);
    change({ waits: null });
  };

  const begin = async (): Promise<void> => {
    // The parser is on its way while the still is looked at, so a click on Play finds it there.
    void import("./guard").catch(() => {});
    if (state.waits !== null) return;
    if (await wasRunning(file.code)) return change({ waits: "stopped" });
    if (closed || !seen) return;
    if ((auto && !calm) || options.hold || left) {
      // Where it was left comes first: one that was paused stays so.
      wantsPlay = left ? left.play === true : auto && !calm;
      // Another try when it next comes into sight.
      if (!wake(options.front ?? options.hold === true)) begun = false;
    }
  };
  let begun = false;
  const sight =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(
          ([entry]) => {
            const now = entry!.isIntersecting && !document.hidden;
            if (now === seen && begun) return;
            seen = now;
            mark.seen = now;
            mark.since = performance.now();
            if (now) {
              if (!begun || (!player && left)) {
                begun = true;
                void begin();
              } else if (wantsPlay) player?.play();
            } else if (player) {
              wantsPlay = player.state.playing || (state.phase === "waking" && wantsPlay);
              player.pause();
            }
          },
          { threshold: 0.2 },
        );
  if (sight) {
    seen = false;
    sight.observe(holder);
  } else void begin();

  const stage: Stage = {
    get state() {
      return state;
    },
    play() {
      allow();
      wantsPlay = true;
      withLife((p) => p.play());
    },
    pause() {
      wantsPlay = false;
      player?.pause();
    },
    toggle: () => (player?.state.playing ? stage.pause() : stage.play()),
    restart() {
      allow();
      wantsPlay = true;
      withLife((p) => p.restart());
    },
    next() {
      const now = player?.state;
      if (state.phase === "live" && now) {
        if (now.step >= now.steps.length - 1) return false;
        if (calm) player!.goTo(now.step + 1, 0, { end: true, play: false });
        else player!.next();
        return true;
      }
      // Before it lives there may still be steps: the file knows.
      if (state.phase === "still" && !state.waits && (file.settings.steps?.length ?? 1) > 1) {
        stage.play();
        return true;
      }
      return false;
    },
    back: () => (state.phase === "live" && player ? player.back() : false),
    goTo(step, time, more) {
      if (state.phase === "live" && player) return player.goTo(step, time, more);
      if (state.waits) return;
      left = { ...left, at: { step, time: more?.end ? (file.settings.steps?.[step]?.seconds ?? 0) : (time ?? 0), carried: more?.carried } };
      wantsPlay = more?.play ?? false;
      wake();
    },
    send: (event) => player?.send(event),
    pointer: (move) => player?.pointer(move),
    ask: (want) => (player ? player.ask(want) : Promise.reject(new Error("The animation does not run."))),
    async snapshot() {
      if (!player || state.phase !== "live") return left ?? {};
      const { events } = await player.ask(["state"]);
      const { step, time, carried, playing } = player.state;
      const at: Moment = { step, time, carried };
      return { at, play: playing, events };
    },
    setCalm(next) {
      calm = next;
      if (calm && player?.state.playing) stage.pause();
    },
    setFront: (front) => void (mark.front = front),
    close() {
      closed = true;
      sight?.disconnect();
      living.delete(mark);
      player?.close();
      player = null;
    },
  };
  return stage;
}
