// What a run-through adds to the top of the presenter's view while it is timed: that it is one, and the ways to pause it, begin it again
// and end it. The time itself is the window's one clock. It only times the talk; nothing here moves it on.

import type { JSX } from "react";

import type { VoiceAsk, VoiceNow } from "../voice/talk-voice.ts";
import { VoiceSwitch } from "../voice/VoiceSwitch.tsx";
import type { Rehearsing } from "./useRehearsal.ts";
import "./rehearsal.css";

export function RehearsalBar({ rehearsing, voice, onVoice }: { rehearsing: Rehearsing; voice?: VoiceNow | null | undefined; onVoice?: ((ask: VoiceAsk) => void) | undefined }): JSX.Element | null {
  const { phase } = rehearsing;
  if (phase !== "running" && phase !== "paused") return null;
  const paused = phase === "paused";
  const startOver = (): void => {
    rehearsing.restart();
    // What was said so far belongs to the run that is forgotten.
    if (voice?.on) onVoice?.("afresh");
  };
  return (
    <div className="ks-pv-rehearsal" role="group" aria-label="Rehearsal" data-phase={phase}>
      <span className="ks-pv-rehearsal-state" role="status">
        {paused ? "Rehearsal paused" : "Rehearsing"}
      </span>
      <button type="button" className="ks-pv-button" aria-pressed={paused} onClick={paused ? rehearsing.resume : rehearsing.pause}>
        {paused ? "Resume" : "Pause"}
      </button>
      <button type="button" className="ks-pv-button" onClick={startOver} title="Forget the time so far and begin again from this slide">
        Start over
      </button>
      {voice && onVoice ? <VoiceSwitch now={voice} onAsk={onVoice} /> : null}
      <button type="button" className="ks-pv-button is-primary" onClick={rehearsing.finish} title="End the run and see how long each slide took">
        Finish
      </button>
    </div>
  );
}
