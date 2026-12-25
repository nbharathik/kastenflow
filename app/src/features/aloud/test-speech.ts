// A stand-in for the web view's speech in tests: it says nothing, keeps what
// it was given, and ends a line when the test says so.

import { vi } from "vitest";

export const voice = (name: string, lang: string, localService = true, usual = false): SpeechSynthesisVoice => ({ name, lang, localService, default: usual, voiceURI: name });

interface Line {
  text: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onstart?: () => void;
  onend?: () => void;
  onerror?: () => void;
}

export function fakeSpeech(voices: SpeechSynthesisVoice[]) {
  let list = voices;
  let now: Line | null = null;
  const said: Line[] = [];
  const events = new EventTarget();
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      rate = 1;
      voice = null;
      constructor(readonly text: string) {}
    },
  );
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => list,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    get speaking() {
      return now !== null;
    },
    pending: false,
    speak(line: Line) {
      now = line;
      said.push(line);
      line.onstart?.();
    },
    cancel() {
      // As the real one does: the line taken back still tells that it ended.
      const was = now;
      now = null;
      was?.onend?.();
    },
  });
  return {
    said,
    texts: () => said.map((l) => l.text),
    now: () => now?.text ?? null,
    end() {
      const was = now;
      now = null;
      was?.onend?.();
    },
    fail() {
      const was = now;
      now = null;
      was?.onerror?.();
    },
    /** The voice stops without a word, as Chromium does with a long text. */
    lose() {
      now = null;
    },
    change(next: SpeechSynthesisVoice[]) {
      list = next;
      events.dispatchEvent(new Event("voiceschanged"));
    },
  };
}
