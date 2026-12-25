// The voice of a run-through: while it is switched on, what is said on each slide is one recording, kept when the talk leaves the slide.
// A slide is recorded the first time the run comes to it; going back to look at one leaves what was said there alone, and only "Record
// again" replaces it.

import { type Microphone, type Recording, openMicrophone, whyNoVoice } from "./microphone.ts";
import type { VoiceHost } from "./voice.ts";

/** What the presenter's window may ask. */
export type VoiceAsk = "on" | "off" | "again" | "afresh" | "pause" | "resume";

/** How the recording stands, for the presenter's window. */
export interface VoiceNow {
  on: boolean;
  /** Whether this slide is being recorded now; a slide that has its recording is not. */
  recording: boolean;
  /** How loud the microphone is, from 0 to 1. */
  level: number;
  /** Why nothing is recorded, or why a recording could not be kept. */
  problem?: string;
}

/** Shorter than this, the slide was only passed by. */
const LEAST_MS = 1000;

export class TalkVoice {
  private microphone: Microphone | null = null;
  private take: { slide: string; recording: Recording; clicks: number[] } | null = null;
  private spot: { slide: string; step: number } | null = null;
  private readonly done = new Set<string>();
  private wanted = false;
  private paused = false;
  private problem: string | undefined;
  private kept: Promise<void> = Promise.resolve();

  constructor(
    private readonly host: VoiceHost,
    private readonly deck: string,
    private readonly open: () => Promise<Microphone> = openMicrophone,
  ) {}

  now(): VoiceNow {
    return { on: this.wanted, recording: this.take !== null && !this.paused, level: this.paused ? 0 : (this.microphone?.level() ?? 0), ...(this.problem ? { problem: this.problem } : {}) };
  }

  /** The talk is here now. */
  at(slide: string, step: number): void {
    const before = this.spot;
    this.spot = { slide, step };
    if (before?.slide !== slide) {
      this.keep();
      this.begin();
    } else if (this.take) {
      // Going back a step forgets when it came: it comes again.
      const { clicks, recording } = this.take;
      clicks.length = Math.min(clicks.length, step);
      while (clicks.length < step) clicks.push(Math.round(recording.ms()));
    }
  }

  async ask(ask: VoiceAsk): Promise<void> {
    if (ask === "on") return this.turnOn();
    if (ask === "off") return this.end();
    if (ask === "pause" || ask === "resume") {
      this.paused = ask === "pause";
      if (this.paused) this.take?.recording.pause();
      else this.take?.recording.resume();
      return;
    }
    this.paused = false;
    if (ask === "afresh") this.done.clear();
    else if (this.spot) this.done.delete(this.spot.slide);
    // What was being said is the one the person does not want.
    this.drop();
    this.begin();
  }

  /** Ends the recording and lets the microphone go; done when the last sound is kept. */
  async end(): Promise<void> {
    this.wanted = false;
    this.keep();
    this.microphone?.close();
    this.microphone = null;
    this.done.clear();
    await this.kept;
  }

  private async turnOn(): Promise<void> {
    if (this.wanted) return;
    this.wanted = true;
    this.problem = undefined;
    try {
      const microphone = await this.open();
      // Switched off, or the show ended, while the question was up.
      if (!this.wanted) return microphone.close();
      this.microphone = microphone;
      this.begin();
    } catch (error) {
      this.wanted = false;
      this.problem = whyNoVoice(error);
    }
  }

  private begin(): void {
    const { microphone, spot } = this;
    if (!microphone || !spot || this.take || this.done.has(spot.slide)) return;
    try {
      const recording = microphone.record();
      if (this.paused) recording.pause();
      // Steps that were there before it began are there from its start.
      this.take = { slide: spot.slide, recording, clicks: Array.from({ length: spot.step }, () => 0) };
    } catch (error) {
      this.problem = whyNoVoice(error);
    }
  }

  private drop(): void {
    const { take } = this;
    this.take = null;
    if (take) void take.recording.stop();
  }

  private keep(): void {
    const { take } = this;
    this.take = null;
    if (!take) return;
    if (take.recording.ms() < LEAST_MS) return void take.recording.stop();
    this.done.add(take.slide);
    const stopped = take.recording.stop();
    // One after the other: each writes the same list.
    this.kept = this.kept.then(async () => {
      try {
        const { sound, ms } = await stopped;
        await this.host.save(this.deck, take.slide, sound, { ms: Math.round(ms), clicks: take.clicks });
      } catch (error) {
        this.done.delete(take.slide);
        this.problem = `A recording could not be kept: ${error instanceof Error ? error.message : String(error)}`;
      }
    });
  }
}
