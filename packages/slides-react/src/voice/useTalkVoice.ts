// The show's side of the recording: it hears what the presenter's window asks, tells the recorder where the talk is, and says how loud
// the microphone is. The sound itself never goes between the windows.

import { useEffect } from "react";

import type { PresentSync } from "../present/sync.ts";
import type { TalkVoice } from "./talk-voice.ts";

/** How often the level is said while the switch is on. */
const TELL_MS = 125;

export function useTalkVoice(voice: TalkVoice | undefined, sync: PresentSync | null | undefined, slide: string | undefined, step: number): void {
  useEffect(() => {
    if (slide !== undefined) voice?.at(slide, step);
  }, [voice, slide, step]);
  useEffect(() => {
    if (!voice || !sync) return;
    let told = "";
    const tell = (): void => {
      const now = voice.now();
      const text = JSON.stringify(now);
      if (text !== told) sync.post({ type: "voice", now });
      told = text;
    };
    const stop = sync.subscribe((message) => {
      if (message.type === "hello") told = "";
      else if (message.type === "voice" && message.ask) void voice.ask(message.ask).then(tell);
    });
    const timer = setInterval(tell, TELL_MS);
    tell();
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [voice, sync]);
}
