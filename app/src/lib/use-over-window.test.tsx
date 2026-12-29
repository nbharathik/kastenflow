import { cleanup, render } from "@testing-library/react";
import { Activity, useRef } from "react";
import { afterEach, expect, it } from "vitest";

import { useOverWindow } from "./use-over-window";

afterEach(cleanup);

function Shown({ on }: { on: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useOverWindow(box, on);
  return <div ref={box} />;
}

it("marks the pane while something in it is over the window, and no longer once that ends, is hidden or is gone", () => {
  const pane = (on: boolean, mode: "visible" | "hidden" = "visible", there = true) => (
    <section className="kasten-pane">
      <Activity mode={mode}>{there ? <Shown on={on} /> : null}</Activity>
    </section>
  );
  const view = render(pane(false));
  const marked = () => view.container.querySelector(".kasten-pane")!.hasAttribute("data-over-window");
  expect(marked()).toBe(false);
  view.rerender(pane(true));
  expect(marked()).toBe(true);
  view.rerender(pane(false));
  expect(marked()).toBe(false);
  view.rerender(pane(true));
  view.rerender(pane(true, "hidden"));
  expect(marked()).toBe(false);
  view.rerender(pane(true));
  expect(marked()).toBe(true);
  view.rerender(pane(true, "visible", false));
  expect(marked()).toBe(false);
});
