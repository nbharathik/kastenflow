// Looks an animation over the way a person would, and says in words what to put right: a fault with its line, words outside the
// picture or over each other, words too small or too pale, a step in which nothing moves. It also makes one sheet of small pictures,
// the start, the middle and the end of every step, so whoever wrote the program can see what they made.

import { type AnimationFile, drawnFrom } from "./file";
import { bestMoment, faultOf, paint, type Picture, pictureAt, type PictureOptions, stepEnd, stepsFor, toBlob, withPlayer } from "./pictures";
import type { Fault, Moment, Player, PlayerState, WordsReport } from "./player";
import { LIGHT } from "./theme";

export interface Remark {
  message: string;
  /** The line of the program it is about, and that line's words. */
  line: number | null;
  code?: string;
}
export interface CheckResult {
  /** It runs, and there is nothing to put right. */
  ok: boolean;
  error: (Fault & { code?: string }) | null;
  warnings: Remark[];
  steps: { name: string; seconds: number; notes?: string }[];
  /** The whole length in seconds; null when it goes on by itself. */
  seconds: number | null;
  controls: { name: string; kind: string }[];
  /** What the program says the picture shows (`description("...")`): it belongs into the file's settings, as `stillOf` gives it. */
  description: string;
  logs: string[];
  /** Three small pictures of every step, on one sheet. */
  sheet: Blob | null;
  /** A still for the file, at the moment it has now or the best one. */
  still: Picture | null;
  /** What the file notes of this run, to keep with the still: what it was drawn from, the steps and the program's own description. */
  settings: Pick<AnimationFile["settings"], "still" | "steps" | "description"> | null;
}

/** What is looked for, with where it begins to matter. */
const LEAST_SIZE = 14;
const LONG = 20;
const SLOW = 25;

const quote = (text: string): string => `“${text.length > 40 ? `${text.slice(0, 38)}…` : text}”`;
const codeAt = (code: string, line: number | null): { code?: string } => {
  const text = line === null ? undefined : code.split("\n")[line - 1]?.trim();
  return text ? { code: text.slice(0, 160) } : {};
};

type Box = [number, number, number, number];
const area = (b: Box): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const shared = (a: Box, b: Box): number => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);

/** What is wrong with the words of one moment, by what is said of each. */
export function remarksOn(words: WordsReport[], size: { width: number; height: number }, where: string): Remark[] {
  const out: Remark[] = [];
  for (const word of words) {
    const [l, t, r, b] = word.box;
    const over = Math.max(-l, -t, r - size.width, b - size.height);
    if (over > 2) out.push({ message: `${quote(word.text)} goes ${Math.ceil(over)} units outside the picture ${where}.`, line: word.line });
    if (word.size < LEAST_SIZE) out.push({ message: `${quote(word.text)} is small (${Math.round(word.size)}). Use 18 or more; ${LEAST_SIZE} is the least that can be read in a room.`, line: word.line });
    if (word.under) out.push({ message: `${quote(word.text)} is ${word.under.struck ? "crossed by" : "hidden behind"} ${word.under.by} ${where}. Move one of them, or put the words in front with toFront().`, line: word.under.line ?? word.line });
    const large = word.size >= 24 || (word.size >= 18 && word.weight >= 600);
    if (word.solid > 0.9 && word.contrast < (large ? 3 : 4.4)) out.push({ message: `${quote(word.text)} is hard to read: its colour is too close to what is behind it (contrast ${word.contrast.toFixed(1)}, at least ${large ? 3 : 4.5} is needed).`, line: word.line });
  }
  for (let i = 0; i < words.length; i++) {
    for (let k = i + 1; k < words.length; k++) {
      const [a, b] = [words[i]!, words[k]!];
      const least = Math.min(area(a.box), area(b.box));
      if (least > 0 && shared(a.box, b.box) / least > 0.12) out.push({ message: `${quote(a.text)} and ${quote(b.text)} lie over each other ${where}.`, line: b.line ?? a.line });
    }
  }
  return out;
}

async function look(player: Player, file: AnimationFile, state: PlayerState): Promise<{ remarks: Remark[]; pictures: { at: Moment; label: string; svg: string }[] }> {
  const remarks: Remark[] = [];
  const add = (remark: Remark): void => {
    // The same words in the same trouble are named once, whatever the step.
    const key = (m: string) => m.replace(/ at the end of step .*$/, "");
    if (!remarks.some((r) => key(r.message) === key(remark.message))) remarks.push(remark);
  };
  const pictures: { at: Moment; label: string; svg: string }[] = [];
  let before: string | null = null;
  const costs: { at: Moment; ms: number }[] = [];
  const last = state.steps.length - 1;
  for (const [i, step] of state.steps.entries()) {
    const name = `${i + 1} ${step.name}`;
    const parts = i < 14 ? [0, 0.5, 1] : [1];
    const marks: string[] = [];
    for (const part of parts) {
      const at = { step: i, time: step.seconds * part };
      const { mark = "", report } = await player.ask(["mark", "report"], at);
      marks.push(mark);
      if (report) {
        costs.push({ at, ms: report.cost });
        if (part === 1) for (const remark of remarksOn(report.words, file, `at the end of step ${i + 1} (${step.name})`)) add(remark);
        if (part === 1) for (const { name: what, line } of report.out) add({ message: `${what} goes outside the picture at the end of step ${i + 1} (${step.name}).`, line });
      }
      if (i < 14) pictures.push({ at, label: `${name}, ${part === 0 ? "start" : part === 1 ? "end" : "middle"} (${at.time.toFixed(1)} s)`, svg: (await pictureAt(player, file, LIGHT, at)).svg });
    }
    const still = marks.every((m) => m === marks[0]);
    if (still && marks[0] !== "" && (i === 0 ? step.seconds > 0 && !state.controls.length : marks[0] === before)) add({ message: `Nothing changes in step ${i + 1} (${step.name}).`, line: null });
    before = marks.at(-1) ?? null;
    if (step.seconds > LONG && !(state.endless && i === last)) add({ message: `Step ${i + 1} (${step.name}) takes ${Math.round(step.seconds)} seconds. A step that people wait for is best under ${LONG}: divide it with step(...).`, line: null });
  }
  const first = state.steps[0]!;
  const { report: early } = await player.ask(["report"], { step: 0, time: Math.min(1, first.seconds || 1) });
  if (early && early.seen === 0) add({ message: "The picture is empty for the first second. Show something at once, such as a title.", line: null });

  // Reached little by little and reached in one jump, a moment has to look the same: a film, a still and going back need that.
  for (const step of [Math.floor(last / 2), last].filter((s, i, all) => all.indexOf(s) === i)) {
    const seconds = Math.min(state.steps[step]!.seconds, 6);
    for (let i = 0; i < 8; i++) await player.ask([], { step, time: (seconds * i) / 8 });
    const { mark, again } = await player.ask(["mark", "again"], { step, time: seconds });
    if (mark !== undefined && mark !== again) {
      add({ message: `Step ${step + 1} looks different when it is jumped to than when it is played. Work every moment out from the time, or use simulate(...); keep nothing in variables of your own between moments.`, line: null });
      break;
    }
  }
  costs.sort((a, b) => a.ms - b.ms);
  const middle = costs[Math.floor(costs.length / 2)];
  let usual = middle?.ms ?? 0;
  // The computer may only have been busy: what is slow is still slow when it is drawn a few times more.
  for (let i = 0; i < 5 && middle && usual > SLOW; i++) {
    await new Promise((done) => setTimeout(done, 40));
    usual = Math.min(usual, (await player.ask(["report"], middle.at)).report?.cost ?? usual);
  }
  if (usual > SLOW) add({ message: `A moment takes ${Math.round(usual)} ms to draw, so it will not run smoothly. Draw fewer things, or draw them on a canvas with draw(...).`, line: null });
  return { remarks, pictures };
}

/** All the small pictures on one sheet, three to a row, each with its name above. */
async function sheetOf(pictures: { label: string; svg: string }[], file: AnimationFile): Promise<Blob | null> {
  if (!pictures.length) return null;
  const [across, gap, head] = [3, 14, 26];
  const width = 380;
  const height = Math.round((width * file.height) / file.width);
  const rows = Math.ceil(pictures.length / across);
  const sheet = Object.assign(document.createElement("canvas"), { width: across * (width + gap) + gap, height: rows * (height + head + gap) + gap });
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "#e9e8e6";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  const one = Object.assign(document.createElement("canvas"), { width, height });
  for (const [i, { label, svg }] of pictures.entries()) {
    const [x, y] = [gap + (i % across) * (width + gap), gap + Math.floor(i / across) * (height + head + gap)];
    await paint(one, svg, file, "#ffffff");
    ctx.fillStyle = "#31302e";
    ctx.font = "600 15px Inter, Helvetica, Arial, sans-serif";
    ctx.fillText(label, x, y + 17, width);
    ctx.drawImage(one, x, y + head);
  }
  return toBlob(sheet);
}

/** Runs an animation out of sight and tells what is right and wrong with it. Never throws for a fault of the program. */
export async function checkAnimation(file: AnimationFile, options: PictureOptions = {}): Promise<CheckResult> {
  const none: CheckResult = { ok: false, error: null, warnings: [], steps: [], seconds: null, controls: [], description: "", logs: [], sheet: null, still: null, settings: null };
  try {
    return await withPlayer(file, options, async (player, state) => {
      const { remarks, pictures } = await look(player, file, state);
      const kept = file.settings.still;
      const at = kept && kept.step < state.steps.length ? { step: kept.step, time: Math.min(kept.time, stepEnd(state, kept.step).time) } : await bestMoment(player, state);
      const still = await pictureAt(player, file, LIGHT, at);
      const warnings = [...state.warnings, ...remarks].map((w) => ({ ...w, ...codeAt(file.code, w.line) }));
      return {
        ok: warnings.length === 0,
        error: null,
        warnings,
        steps: stepsFor(state).map(({ name, seconds, notes }) => ({ name, seconds, ...(notes && { notes }) })),
        seconds: state.endless ? null : Math.round(state.steps.reduce((sum, s) => sum + s.seconds, 0) * 100) / 100,
        controls: state.controls,
        description: state.about,
        logs: state.logs,
        sheet: await sheetOf(pictures, file),
        still,
        settings: { still: { of: await drawnFrom(file), step: still.step, time: Math.round(still.time * 1000) / 1000 }, steps: stepsFor(state), ...(state.about && { description: state.about }) },
      };
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    const fault = faultOf(error) ?? { kind: "program" as const, line: null, message: error instanceof Error ? error.message : String(error) };
    const broken = /^SyntaxError/.test(fault.message) ? (await import("./guard")).firstBroken(file.code) : null;
    const line = broken ?? fault.line;
    const warnings = (fault.warnings ?? []).map((w) => ({ ...w, ...codeAt(file.code, w.line) }));
    return { ...none, error: { ...fault, line, ...codeAt(file.code, line) }, warnings, logs: fault.logs ?? [] };
  }
}

/** The result in plain words, short enough for an AI assistant to read whole. */
export function sayCheck(result: CheckResult): string {
  const at = ({ line, code }: { line: number | null; code?: string }) => (line === null ? "" : `\n  line ${line}${code ? `: ${code}` : ""}`);
  const said = result.logs.length ? [`console.log: ${result.logs.slice(0, 10).join(" | ")}`] : [];
  const remarks = result.warnings.map((w) => `- ${w.message}${at(w)}`).join("\n");
  if (result.error) return [`It does not run. ${result.error.message}${at(result.error)}`, ...(remarks ? [`Noticed before that, and perhaps the cause:\n${remarks}`] : []), ...said].join("\n\n");
  const steps = result.steps.map((s, i) => `${i + 1}. ${s.name} (${s.seconds.toFixed(1)} s)`).join("\n");
  const long = result.seconds === null ? "It goes on by itself." : `It lasts ${result.seconds.toFixed(1)} seconds.`;
  const parts = [`It runs. ${long}\n${steps}`];
  if (result.controls.length) parts.push(`People can use: ${result.controls.map((c) => `${c.name} (${c.kind})`).join(", ")}.`);
  parts.push(result.warnings.length ? `To put right:\n${remarks}` : "Nothing to put right.");
  return [...parts, ...said].join("\n\n");
}
