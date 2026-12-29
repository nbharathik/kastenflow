// Reads sentences aloud, one after the other, with a voice of this computer.
// Each is handed over by itself: a web view stops a long text after some
// fifteen seconds, and so speed, pause and a step take effect at once. Pause
// remembers the sentence and says it again from its start, because the web
// views' own pause does nothing on some systems.

import { startInterval } from "../../lib/use-interval";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { localVoices, voiceFor } from "./local-voices";
import { NOT_READING, useAloud } from "./state";

/** Something to read: the sentences of a page, or a slide's notes. */
export interface Source {
  label: string;
  /** The deck, when these are a slide's notes. */
  deck?: string;
  lang: string;
  lines: readonly string[];
  /** Which line to begin with. */
  start?: number;
  /** Line `at` begins; `before` is the one read until now, null after a step the person took. */
  onLine?(at: number, before: number | null): void;
  /** Whether line `at` is still there: words taken out meanwhile are not read. */
  has?(at: number): boolean;
  /** What comes after the last line (the next slide), if anything. */
  next?(): Source | null;
  /** The reading ended or something else is read. */
  onStop?(): void;
}

/** How often it is looked whether the voice still speaks. */
const LOOK = 1000;
/** Lines in a row that no voice said, before it gives up. */
const SILENT = 3;

let source: Source | null = null;
/** Counts what was handed to the voice, so what an earlier line still reports is not heard. */
let turn = 0;
/** Held here: a web view can lose the end of an utterance that nothing refers to. */
let speaking: { utterance: SpeechSynthesisUtterance; started: boolean; quiet: number; again: boolean; since: number } | null = null;
let silent = 0;
let stopLooking: (() => void) | null = null;

const now = () => useAloud.getState();

/** Takes back what the voice was given. */
function hush(): void {
  turn += 1;
  speaking = null;
  window.speechSynthesis?.cancel();
}

/** Stops at once and puts the bar away. */
export function stopAloud(): void {
  const was = source;
  source = null;
  silent = 0;
  stopLooking?.();
  stopLooking = null;
  hush();
  useAloud.setState(NOT_READING);
  was?.onStop?.();
}

function giveUp(words: string): void {
  stopAloud();
  useWorkspace.getState().toast(words, "failed");
}

function say(again = false): void {
  if (!source) return;
  hush();
  const mine = turn;
  // Asked for each line: voices come and go, and one that is not of this computer is never used.
  const voice = voiceFor(localVoices(), source.lang);
  if (!voice) return giveUp("This computer has no voice to read aloud with");
  const utterance = new SpeechSynthesisUtterance(source.lines[now().at] ?? "");
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = usePrefs.getState().aloudRate;
  const line = { utterance, started: false, quiet: 0, again, since: Date.now() };
  utterance.onstart = () => {
    line.started = true;
    if (mine === turn) silent = 0;
  };
  utterance.onend = () => mine === turn && goOn();
  utterance.onerror = () => mine === turn && missed();
  speaking = line;
  window.speechSynthesis.speak(utterance);
}

/** A line the voice did not say: the next one, unless it never says any. */
function missed(): void {
  silent += 1;
  if (silent >= SILENT) giveUp("The voice of this computer does not answer");
  else goOn();
}

/** Some web views never tell that a line ended, or lose one handed over right after another was taken back. */
function look(): void {
  if (!speaking || now().status !== "playing") return;
  const { speaking: busy, pending } = window.speechSynthesis;
  const words = speaking.utterance.text.length;
  // Far longer than the slowest voice takes for these words.
  const stuck = Date.now() - speaking.since > 15_000 + (words * 250) / speaking.utterance.rate;
  if ((busy || pending) && !stuck) {
    speaking.quiet = 0;
    return;
  }
  speaking.quiet += 1;
  if (speaking.quiet < 2 && !stuck) return;
  if (speaking.started) goOn();
  else if (!speaking.again) say(true);
  else missed();
}

/** The nearest line from `at`, going `by`, that is still there; -1 when there is none. */
function lineFrom(at: number, by: 1 | -1): number {
  if (!source) return -1;
  for (let i = at; i >= 0 && i < source.lines.length; i += by) if (source.has?.(i) !== false) return i;
  return -1;
}

function show(at: number, before: number | null): void {
  useAloud.setState({ at });
  source?.onLine?.(at, before);
}

function goOn(): void {
  const { at } = now();
  const next = lineFrom(at + 1, 1);
  if (next >= 0) {
    show(next, at);
    say();
    return;
  }
  const after = source?.next?.() ?? null;
  if (after) startAloud(after);
  else stopAloud();
}

/** Starts reading, in place of whatever was read. */
export function startAloud(what: Source): void {
  if (source) stopAloud();
  source = what;
  const at = lineFrom(Math.max(0, what.start ?? 0), 1);
  if (at < 0) return stopAloud();
  useAloud.setState({ status: "playing", at, count: what.lines.length, label: what.label, deck: what.deck ?? "" });
  stopLooking = startInterval(look, LOOK);
  show(at, null);
  say();
}

export function pauseAloud(): void {
  if (now().status !== "playing") return;
  hush();
  useAloud.setState({ status: "paused" });
}

export function playAloud(): void {
  if (now().status !== "paused") return;
  useAloud.setState({ status: "playing" });
  source?.onLine?.(now().at, null);
  say();
}

export const toggleAloud = (): void => (now().status === "playing" ? pauseAloud() : playAloud());

/** One sentence back or on; while paused it only moves the mark. */
export function stepAloud(by: 1 | -1): void {
  const { at, status } = now();
  if (status === "off") return;
  const to = lineFrom(at + by, by);
  if (to < 0 && by === 1) return goOn();
  show(to < 0 ? at : to, null);
  if (status === "playing") say();
}

/** Keeps the speed for next time, and says the sentence again with it. */
export function setAloudRate(aloudRate: number): void {
  usePrefs.getState().set({ aloudRate });
  if (now().status === "playing") say();
}
