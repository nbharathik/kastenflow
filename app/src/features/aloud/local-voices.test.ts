import { afterEach, expect, it, vi } from "vitest";

import { canReadAloud, voiceFor, watchLocalVoices } from "./local-voices";
import { fakeSpeech, voice } from "./test-speech";

afterEach(() => vi.unstubAllGlobals());

it("picks the very language, then the same one, then the usual, and never a voice that is not local", () => {
  const list = [voice("Far", "de-DE", false), voice("Anna", "de-AT"), voice("Sam", "en-US", true, true), voice("Kate", "en_GB")];
  expect(voiceFor(list, "en-GB")?.name).toBe("Kate");
  expect(voiceFor(list, "de-DE")?.name).toBe("Anna");
  expect(voiceFor(list, "fi")?.name).toBe("Sam");
  expect(voiceFor([voice("Far", "en", false, true)], "en")).toBeNull();
});

it("is there only with a voice of this computer, and looks again when the voices change", () => {
  const speech = fakeSpeech([voice("Far", "en", false)]);
  const stop = watchLocalVoices();
  expect(canReadAloud()).toBe(false);
  speech.change([voice("Near", "en")]);
  expect(canReadAloud()).toBe(true);
  expect(document.documentElement.hasAttribute("data-aloud")).toBe(true);
  speech.change([]);
  expect(canReadAloud()).toBe(false);
  expect(document.documentElement.hasAttribute("data-aloud")).toBe(false);
  stop();
});
