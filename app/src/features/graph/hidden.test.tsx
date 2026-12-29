// The graph when its tab is hidden and shown again: the view stays where the
// person moved it, and the layout goes on instead of starting over.

import { act, cleanup, render, renderHook } from "@testing-library/react";
import { Activity, createRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GraphNode } from "../../lib/vault/types";
import type { Tick } from "./drive";
import { GraphCanvas, type GraphCanvasHandle } from "./GraphCanvas";
import { SHOW_ALL, modelOf } from "./graph-model";
import type { runLayout } from "./run-layout";
import { useLayout } from "./use-layout";

/** The layouts asked for, which the test moves along itself. */
const runs = vi.hoisted(() => [] as { known: boolean; tick(tick: Tick): void; stopped: boolean }[]);
vi.mock("./run-layout", () => ({
  runLayout: ((job, tick) => {
    const run = { known: job.start != null, tick, stopped: false };
    runs.push(run);
    return () => void (run.stopped = true);
  }) satisfies typeof runLayout,
}));

const node = (id: string, links = 0): GraphNode => ({ id, path: id, title: id, kind: "page", project: null, links });
const model = modelOf({ nodes: [node("a.md", 1), node("b.md", 1)], edges: [{ from: 0, to: 1 }] }, SHOW_ALL);

beforeEach(() => {
  localStorage.clear();
  runs.length = 0;
  document.documentElement.dataset.motion = "off";
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.motion;
  vi.restoreAllMocks();
});

describe("a graph whose tab was hidden", () => {
  it("is still where the person moved the view", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 400, height: 300 } as DOMRect);
    const canvas = createRef<GraphCanvasHandle>();
    const places = { current: Float32Array.from([0, 0, 120, 0]) };
    const handlers = { select() {}, open() {}, openHere() {}, context() {}, createAt() {}, linkTo() {}, linkOnto() {} };
    const tab = (shown: boolean) => (
      <Activity mode={shown ? "visible" : "hidden"}>
        <GraphCanvas ref={canvas} model={model} places={places} handlers={handlers} label="Graph" colourBy="kind" selected={-1} nameAll editable />
      </Activity>
    );
    const view = render(tab(true));
    const fitted = canvas.current!.screenOf(1);
    canvas.current!.zoomBy(2);
    const left = canvas.current!.screenOf(1);
    expect(left).not.toEqual(fitted);
    const away = (meanwhile = () => {}) => {
      view.rerender(tab(false));
      meanwhile();
      view.rerender(tab(true));
      // The layout has its picture drawn each time the tab is shown.
      canvas.current!.frame();
    };
    away();
    expect(canvas.current!.screenOf(1)).toEqual(left);
    // Fitted again on purpose, it follows the picture as before.
    canvas.current!.fit();
    away(() => (places.current = Float32Array.from([0, 0, 600, 0])));
    expect(canvas.current!.screenOf(1)!.x).toBeLessThan(400);
  });

  it("goes on with a layout that had not settled, and starts from nothing only when asked", async () => {
    let shown = true;
    const wrapper = ({ children }: { children: ReactNode }) => <Activity mode={shown ? "visible" : "hidden"}>{children}</Activity>;
    const run = renderHook(({ round }) => useLayout(model, "vault", () => {}, round), { wrapper, initialProps: { round: 0 } });
    const away = async (round: number) => {
      shown = false;
      run.rerender({ round });
      shown = true;
      await act(async () => run.rerender({ round }));
    };
    act(() => runs[0]!.tick({ positions: Float32Array.from([0, 0, 10, 0]), settled: false, steps: 3 }));
    await away(0);
    expect(runs.map((r) => [r.known, r.stopped])).toEqual([
      [false, true],
      [true, false],
    ]);
    expect(run.result.current.settled).toBe(false);
    act(() => runs[1]!.tick({ positions: Float32Array.from([0, 0, 50, 0]), settled: true, steps: 9 }));
    await away(0);
    expect(run.result.current.settled).toBe(true);
    expect(runs).toHaveLength(2);

    // Laid out again once for the button, not each time the tab is shown after it.
    await act(async () => run.rerender({ round: 1 }));
    expect(runs[2]!.known).toBe(false);
    act(() => runs[2]!.tick({ positions: Float32Array.from([0, 0, 40, 0]), settled: true, steps: 9 }));
    await away(1);
    expect(runs).toHaveLength(3);
    expect([...run.result.current.places.current!]).toEqual([0, 0, 40, 0]);
  });
});
