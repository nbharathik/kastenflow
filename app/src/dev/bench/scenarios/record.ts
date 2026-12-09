// Recorded mode: the person clicks around, and each open is timed from the
// pointer or key just before it.

import { onMark } from "../../../lib/trace";
import { marksBetween, round, split, type Run } from "../report";

export interface RecordedOpen {
  path: string | undefined;
  /** Input to `open:wanted`, when an input came within 100 ms before it. */
  inputToWanted: number | null;
  inputToPainted: number | null;
  split: Record<string, number>;
}

interface Pending {
  path: string | undefined;
  input: number | null;
  wanted: number;
  painted: number | null;
}

const INPUT_WINDOW_MS = 100;

let stopListening: (() => void) | null = null;
let pending: Pending[] = [];

export function record(): void {
  stopListening?.();
  pending = [];
  let lastInput = -Infinity;
  const onInput = (e: Event) => void (lastInput = e.timeStamp);
  addEventListener("pointerdown", onInput, true);
  addEventListener("keydown", onInput, true);
  const off = onMark((name, path, time) => {
    if (name === "open:wanted") {
      pending.push({ path, input: time - lastInput <= INPUT_WINDOW_MS ? lastInput : null, wanted: time, painted: null });
    } else if (name === "open:painted") {
      const open = [...pending].reverse().find((p) => p.painted === null);
      if (open) open.painted = time;
    }
  });
  stopListening = () => {
    removeEventListener("pointerdown", onInput, true);
    removeEventListener("keydown", onInput, true);
    off();
  };
  console.log("KastenFlow bench recording: click around, then __kastenBench.stop()");
}

export function stop(): RecordedOpen[] {
  stopListening?.();
  stopListening = null;
  const out = pending.map((p): RecordedOpen => {
    const run: Run = { ms: 0, marks: p.painted === null ? [] : marksBetween(p.wanted, p.painted) };
    return {
      path: p.path,
      inputToWanted: p.input === null ? null : round(p.wanted - p.input),
      inputToPainted: p.input === null || p.painted === null ? null : round(p.painted - p.input),
      split: split([run]),
    };
  });
  pending = [];
  return out;
}
