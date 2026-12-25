// What a screen reader is told on the slide: the slide shown, once, and where a thing went after the arrow keys rest.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { EditorUi } from "../ui-state.ts";
import { SlideCanvas } from "./SlideCanvas.tsx";
import { MOVE_PAUSE, SLIDE_PAUSE, SlideVoice } from "./SlideVoice.tsx";

beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function setup() {
  const made = await openDeck({ slides: 4, hidden: [2] });
  const view = render(
    <>
      <div className="ks-fs-list" tabIndex={0} />
      <div className="ks-stage" tabIndex={0} role="application" aria-label="Slide">
        <SlideVoice session={made.session} />
      </div>
    </>,
  );
  const stage = screen.getByRole("application");
  stage.focus();
  const said = () => stage.querySelector("[aria-live]")!.textContent;
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  return { ...made, view, stage, said, wait, ids: idsOf(made.session) };
}

describe("the slide shown", () => {
  it("is said once the paging pauses, and not when the editor opens", async () => {
    const { session, said, wait } = await setup();
    wait(1000);
    expect(said()).toBe("");
    act(() => session.goBy(1));
    wait(SLIDE_PAUSE / 2);
    act(() => session.goBy(1));
    expect(said()).toBe("");
    wait(SLIDE_PAUSE);
    expect(said()).toBe("Slide 3: Slide 3, skipped when presenting");
  });

  it("is left to the list of slides while that has the keys", async () => {
    const { session, view, said, wait } = await setup();
    view.container.querySelector<HTMLElement>(".ks-fs-list")!.focus();
    act(() => session.goBy(1));
    wait(1000);
    expect(said()).toBe("");
  });
});

describe("what comes and goes", () => {
  it("is said when a thing is deleted, and when undo brings it back", async () => {
    const { session, said, wait } = await setup();
    const box = session.slide.elements[0]!;
    act(() => session.select([box.id]));
    act(() => session.elements.remove());
    wait(SLIDE_PAUSE);
    expect(said()).toMatch(/ removed$/);
    act(() => void session.undo());
    wait(SLIDE_PAUSE);
    expect(said()).toMatch(/ added$/);
  });
});

describe("the arrow keys", () => {
  it("say where a thing went, once they rest", async () => {
    const { session, stage, said, wait } = await setup();
    const box = session.slide.elements[0]!;
    act(() => session.select([box.id]));
    const at = session.elements.boxOf(box)!;
    for (let i = 0; i < 5; i++) {
      fireEvent.keyDown(stage, { key: "ArrowRight" });
      act(() => session.elements.nudge(10, 0));
      wait(100);
    }
    expect(said()).toBe("");
    wait(MOVE_PAUSE);
    expect(said()).toBe(`Text box moved to ${Math.round(at.x + 50)}, ${Math.round(at.y)}`);
  });

  it("say nothing when nothing moved", async () => {
    const { session, stage, said, wait } = await setup();
    act(() => session.select([session.slide.elements[0]!.id]));
    fireEvent.keyDown(stage, { key: "ArrowRight" });
    wait(MOVE_PAUSE * 2);
    expect(said()).toBe("");
  });
});

it("the slide's area says how to get about and out", async () => {
  const { session } = await openDeck({ slides: 1 });
  render(<SlideCanvas session={session} ui={new EditorUi()} />);
  const words = document.getElementById(document.querySelector(".ks-stage")!.getAttribute("aria-describedby")!);
  expect(words?.textContent?.trim()).toBe("Tab goes through the things on the slide, F6 leaves it.");
});
