import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../workspace/prefs";
import AloudBar, { nextRate } from "./AloudBar";
import { pauseAloud, playAloud, setAloudRate, startAloud, stepAloud, stopAloud } from "./player";
import { useAloud } from "./state";
import { fakeSpeech, voice } from "./test-speech";

let speech: ReturnType<typeof fakeSpeech>;
const lines = ["One.", "Two.", "Three."];
const state = () => useAloud.getState();

beforeEach(() => {
  vi.useFakeTimers();
  speech = fakeSpeech([voice("Far", "en-US", false, true), voice("Near", "en-GB")]);
  usePrefs.getState().set({ aloudRate: 1 });
});
afterEach(() => {
  stopAloud();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("reading", () => {
  it("says one sentence after the other with a voice of this computer, then ends", () => {
    const onStop = vi.fn();
    startAloud({ label: "Page", lang: "en-US", lines, onStop });
    expect(speech.said[0]!.voice!.name).toBe("Near");
    speech.end();
    speech.end();
    expect(speech.texts()).toEqual(lines);
    expect(state()).toMatchObject({ status: "playing", at: 2, count: 3 });
    speech.end();
    expect(state().status).toBe("off");
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("pauses, and says the sentence again from its start", () => {
    startAloud({ label: "Page", lang: "en", lines, start: 1 });
    pauseAloud();
    expect(speech.now()).toBeNull();
    expect(state()).toMatchObject({ status: "paused", at: 1 });
    playAloud();
    expect(speech.texts()).toEqual(["Two.", "Two."]);
  });

  it("steps back and on, without a word while paused", () => {
    startAloud({ label: "Page", lang: "en", lines });
    stepAloud(1);
    expect(speech.now()).toBe("Two.");
    stepAloud(-1);
    stepAloud(-1);
    expect(speech.now()).toBe("One.");
    pauseAloud();
    const before = speech.said.length;
    stepAloud(1);
    expect(state().at).toBe(1);
    expect(speech.said).toHaveLength(before);
  });

  it("keeps the speed and uses it at once", () => {
    startAloud({ label: "Page", lang: "en", lines });
    setAloudRate(1.5);
    expect(speech.said.at(-1)).toMatchObject({ text: "One.", rate: 1.5 });
    expect(usePrefs.getState().aloudRate).toBe(1.5);
    expect([nextRate(1), nextRate(2)]).toEqual([1.25, 0.75]);
  });

  it("passes over a sentence that was taken out", () => {
    startAloud({ label: "Page", lang: "en", lines, has: (at) => at !== 1 });
    speech.end();
    expect(speech.now()).toBe("Three.");
  });

  it("ends the first when another starts", () => {
    const onStop = vi.fn();
    startAloud({ label: "One", lang: "en", lines, onStop });
    startAloud({ label: "Two", lang: "en", lines: ["Other."] });
    expect(onStop).toHaveBeenCalledOnce();
    expect(state()).toMatchObject({ label: "Two", count: 1 });
    expect(speech.now()).toBe("Other.");
  });

  it("goes on with what comes next", () => {
    startAloud({ label: "Slide 1", lang: "en", lines: ["One."], next: () => ({ label: "Slide 2", lang: "en", lines: ["Two."] }) });
    speech.end();
    expect(state().label).toBe("Slide 2");
    expect(speech.now()).toBe("Two.");
  });
});

describe("a voice that fails", () => {
  it("goes on when a web view never says that a line ended", () => {
    startAloud({ label: "Page", lang: "en", lines });
    speech.lose();
    vi.advanceTimersByTime(2100);
    expect(speech.now()).toBe("Two.");
  });

  it("gives up after a few lines that were not said", () => {
    startAloud({ label: "Page", lang: "en", lines: ["a", "b", "c", "d", "e"] });
    const speak = vi.spyOn(window.speechSynthesis, "speak").mockImplementation(() => {});
    for (let i = 0; i < 3; i++) (speech.said.at(-1) as { onerror?: () => void }).onerror?.();
    vi.advanceTimersByTime(20_000);
    expect(state().status).toBe("off");
    speak.mockRestore();
  });

  it("stops rather than use a voice that sends the words away", () => {
    speech.change([voice("Far", "en", false, true)]);
    startAloud({ label: "Page", lang: "en", lines });
    expect(speech.said).toHaveLength(0);
    expect(state().status).toBe("off");
  });
});

describe("the bar", () => {
  it("answers its keys from anywhere, and Escape stops at once", () => {
    const field = document.body.appendChild(document.createElement("textarea"));
    field.focus();
    startAloud({ label: "Page", lang: "en", lines });
    render(<AloudBar />);
    act(() => void fireEvent.keyDown(field, { key: "F7" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    act(() => void fireEvent.keyDown(field, { key: "F7", shiftKey: true }));
    expect(screen.getByText("1 of 3")).toBeTruthy();
    act(() => void fireEvent.keyDown(field, { key: "F9" }));
    expect(state().status).toBe("paused");
    expect(screen.getByRole("button", { name: /Go on reading/ })).toBeTruthy();
    act(() => void fireEvent.keyDown(field, { key: "Escape" }));
    expect(state().status).toBe("off");
    expect(speech.now()).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("does not take the focus on a press, nor speak over the voice", () => {
    startAloud({ label: "Page", lang: "en", lines });
    const { container } = render(<AloudBar />);
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: /Pause/ }))).toBe(false);
    expect(container.querySelector("[aria-live], [role=status]")).toBeNull();
  });
});
