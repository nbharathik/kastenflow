// A page opened with the mouse has the keys: also when the page before it stays on the screen while it is read.

import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useFocusOnOpen } from "./page-focus";

let frames: FrameRequestCallback[] = [];
/** A frame, with the moment after it was drawn. */
const frame = () =>
  act(async () => {
    frames.splice(0).forEach((run) => run(0));
    await new Promise((resolve) => setTimeout(resolve, 5));
  });

/** A pane: the place it is at, and the page that is drawn in it by now. */
function Pane({ place, shown }: { place: string; shown: string | null }) {
  const root = useRef<HTMLDivElement>(null);
  useFocusOnOpen(root, place, true, false);
  return (
    <>
      <div tabIndex={0} data-list-keys="" data-testid="list" />
      <div ref={root}>
        {shown && (
          <div key={shown} className="kasten-page">
            <div className="kasten-page-main" data-page={shown}>
              <a href="#b">A link</a>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
const at = () => (document.activeElement as HTMLElement).dataset.page;

beforeEach(() => {
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => frames.push(run));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("waits for the page that was opened, not the one still shown", async () => {
  const { rerender, getByTestId } = render(<Pane place="a" shown="a" />);
  getByTestId("list").focus();
  // jsdom takes every focus for one by keys; a press of the pointer says otherwise.
  window.dispatchEvent(new Event("pointerdown"));
  rerender(<Pane place="b" shown="a" />);
  await frame();
  expect(at()).toBeUndefined();
  rerender(<Pane place="b" shown="b" />);
  await frame();
  expect(at()).toBe("b");
});

it("goes on to the page a link led to, though the link had the focus", async () => {
  const { rerender, container } = render(<Pane place="a" shown="a" />);
  container.querySelector("a")!.focus();
  rerender(<Pane place="b" shown="a" />);
  await frame();
  rerender(<Pane place="b" shown="b" />);
  await frame();
  expect(at()).toBe("b");
});

it("goes on into a page from the box of the view it was opened from", async () => {
  const { rerender, container } = render(<Pane place="tasks" shown={null} />);
  const box = container.lastElementChild as HTMLElement;
  box.tabIndex = -1;
  box.dataset.focusRests = "";
  box.focus();
  rerender(<Pane place="b" shown={null} />);
  await frame();
  rerender(<Pane place="b" shown="b" />);
  await frame();
  expect(at()).toBe("b");
});

it("takes a page that is there at once for the new one", async () => {
  const { rerender, container } = render(<Pane place="a" shown="a" />);
  container.querySelector("a")!.focus();
  rerender(<Pane place="b" shown="b" />);
  await frame();
  expect(at()).toBe("b");
});
