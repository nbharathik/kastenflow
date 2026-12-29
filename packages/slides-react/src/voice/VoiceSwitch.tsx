import type { JSX } from "react";

import type { VoiceAsk, VoiceNow } from "./talk-voice.ts";
import "./voice.css";

/** How loud the microphone is. */
export function VoiceLevel({ level }: { level: number }): JSX.Element {
  return (
    <span className="ks-voice-level" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      <span style={{ transform: `scaleX(${level.toFixed(2)})` }} />
    </span>
  );
}

/** The switch that records what is said on each slide of a run-through. */
export function VoiceSwitch({ now, onAsk }: { now: VoiceNow; onAsk(ask: VoiceAsk): void }): JSX.Element {
  return (
    <>
      <button type="button" className="ks-pv-button" role="switch" aria-checked={now.on} onClick={() => onAsk(now.on ? "off" : "on")} title="Record what you say on each slide">
        <span className="ks-voice-dot" aria-hidden="true" />
        Record my voice
      </button>
      {now.on ? (
        <>
          <VoiceLevel level={now.level} />
          <button type="button" className="ks-pv-button" onClick={() => onAsk("again")} title="Forget what was said on this slide and record it again">
            Record this slide again
          </button>
        </>
      ) : null}
      {now.problem ? (
        <span className="ks-pv-fact" role="alert">
          {now.problem}
        </span>
      ) : null}
    </>
  );
}
