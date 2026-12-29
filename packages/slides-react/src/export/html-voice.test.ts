import { expect, it, vi } from "vitest";

import { attachVoice, stepTimes } from "./html-voice.js";

it("steps come when they were clicked, and the rest are spread over what is left", () => {
  expect(stepTimes([700], 1, 3000)).toEqual([700]);
  expect(stepTimes([], 2, 3000)).toEqual([1000, 2000]);
  expect(stepTimes([1000, 1500, 2000], 2, 3000)).toEqual([1000, 1500]);
});

it("plays the slide's sound when asked, and goes to the next slide when it ends", async () => {
  document.body.innerHTML = '<div id="h"></div><section data-slide="a"></section><section data-slide="b"></section>';
  const sections = [...document.querySelectorAll("section")];
  let h = 0;
  const heard: Record<string, () => void> = {};
  const reveal = {
    configure: vi.fn(),
    on: (type: string, act: () => void) => void (heard[type] = act),
    getCurrentSlide: () => sections[h],
    getIndices: () => ({ h }),
    getHorizontalSlides: () => sections,
    nextFragment: vi.fn(),
    slide: (to: number) => {
      h = to;
      heard["slidechanged"]?.();
    },
  };
  const sound = Object.assign(document.createElement("audio"), { play: vi.fn(async () => {}), pause: vi.fn() });
  const voice = attachVoice(reveal, document.getElementById("h")!, { slides: { a: { at: 0, ms: 1000, clicks: [] }, b: { at: 1, ms: 1000, clicks: [] } }, sounds: ["data:a", "data:b"] }, false, () => sound);
  expect(sound.play).not.toHaveBeenCalled();
  [...document.querySelectorAll("button")].find((one) => one.textContent === "Play the talk")?.click();
  expect(sound.src).toBe("data:a");
  sound.dispatchEvent(new Event("ended"));
  expect([h, sound.src]).toEqual([1, "data:b"]);
  // The sound before was cut short by this one, which is not a browser that refuses to play.
  sound.play.mockRejectedValueOnce(Object.assign(new Error("interrupted"), { name: "AbortError" }));
  reveal.slide(1);
  await new Promise((done) => setTimeout(done));
  expect(voice.playing()).toBe(true);
  sound.dispatchEvent(new Event("ended"));
  expect(voice.playing()).toBe(false);
});
