import { expect, it, vi } from "vitest";

import type { Microphone } from "./microphone.ts";
import { TalkVoice } from "./talk-voice.ts";
import type { VoiceTake } from "./voice.ts";

/** A talk whose time is set by hand, and what was kept of it. */
function talk() {
  const time = { ms: 0 };
  const saved: [string, VoiceTake][] = [];
  const close = vi.fn();
  const microphone: Microphone = {
    level: () => 0.5,
    record: () => {
      const from = time.ms;
      return { ms: () => time.ms - from, pause: vi.fn(), resume: vi.fn(), stop: async () => ({ sound: new Blob(["x"]), ms: time.ms - from }) };
    },
    close,
  };
  const save = vi.fn(async (_deck: string, slide: string, _sound: Blob, take: VoiceTake) => {
    saved.push([slide, take]);
    return {};
  });
  const voice = new TalkVoice({ list: async () => ({}), sound: async () => new Blob(), save, remove: async () => ({}) }, "d-1", async () => microphone);
  return { voice, time, saved, save, close };
}

it("keeps what is said on each slide with its clicks, and going back to look keeps it as it was", async () => {
  const { voice, time, saved, close } = talk();
  voice.at("s-1", 0);
  expect(voice.now().on).toBe(false);
  await voice.ask("on");
  time.ms = 2000;
  voice.at("s-1", 1);
  time.ms = 5000;
  voice.at("s-2", 0);
  // Back to the first slide for a while: it has its recording.
  time.ms = 8000;
  voice.at("s-1", 0);
  expect(voice.now().recording).toBe(false);
  time.ms = 9000;
  await voice.ask("again");
  expect(voice.now().recording).toBe(true);
  time.ms = 13_000;
  // Passed by.
  voice.at("s-3", 0);
  time.ms = 13_200;
  voice.at("s-4", 0);
  await voice.end();
  expect(saved).toEqual([
    ["s-1", { ms: 5000, clicks: [2000] }],
    ["s-2", { ms: 3000, clicks: [] }],
    ["s-1", { ms: 4000, clicks: [] }],
  ]);
  expect(close).toHaveBeenCalled();
});

it("says so when a recording could not be kept, and records the slide the next time", async () => {
  const { voice, time, save } = talk();
  save.mockRejectedValueOnce(new Error("the disk is full"));
  voice.at("s-1", 0);
  await voice.ask("on");
  time.ms = 2000;
  voice.at("s-2", 0);
  await vi.waitFor(() => expect(voice.now().problem).toContain("the disk is full"));
  voice.at("s-1", 0);
  expect(voice.now().recording).toBe(true);
  await voice.end();
});
