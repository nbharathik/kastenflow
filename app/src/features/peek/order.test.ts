import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { besideAt, orderOf, peekStep, usePeekOrder } from "./order";
import { usePeek } from "./store";
import { fitPeek } from "./width";

const TWENTY = Array.from({ length: 20 }, (_, i) => `library/${i}.md`);
const now = () => usePeek.getState();

beforeEach(() => {
  document.body.innerHTML = "";
  usePeek.setState({ peek: null, back: [], forward: [], row: null, closed: null, growing: false });
});

describe("going along the list beside a peek", () => {
  it("goes through twenty pages and back, with no step in the way back for any of them", () => {
    const list = renderHook(() => usePeekOrder(TWENTY));
    now().open(TWENTY[0]!, "side");
    expect(orderOf(now().row)).toMatchObject({ at: 0, whole: true });
    for (let i = 1; i < 20; i++) {
      expect(peekStep(1)).toBe(true);
      expect(now().peek).toEqual({ path: TWENTY[i], mode: "side" });
    }
    expect(peekStep(1)).toBe(false);
    expect(now().back).toEqual([]);
    for (let i = 18; i >= 0; i--) expect(peekStep(-1) && now().peek?.path).toBe(TWENTY[i]);
    expect(besideAt(-1)).toBeNull();
    list.unmount();
    expect(orderOf(TWENTY[0]!)).toBeNull();
  });

  it("follows the order as it is filtered and sorted now", () => {
    const list = renderHook(({ paths }) => usePeekOrder(paths), { initialProps: { paths: TWENTY } });
    now().open(TWENTY[5]!, "side");
    list.rerender({ paths: [TWENTY[9]!, TWENTY[5]!, TWENTY[2]!] });
    expect([besideAt(-1), besideAt(1)]).toEqual([TWENTY[9], TWENTY[2]]);
    list.unmount();
  });

  it("reads the order from what is drawn where the view does not say it, without a count", () => {
    document.body.innerHTML = '<div class="kasten-pane"><a data-opens="a.md"></a><b data-opens="b.md"></b><i data-opens="b.md"></i><a data-opens="c.md"></a></div>';
    expect(orderOf("b.md")).toEqual({ paths: ["a.md", "b.md", "c.md"], at: 1, whole: false });
  });

  it("counts on from the row a link in the peek was followed from", () => {
    const list = renderHook(() => usePeekOrder(TWENTY));
    now().open(TWENTY[3]!, "side");
    now().open("library/elsewhere.md");
    expect(now().back).toEqual([TWENTY[3]]);
    expect(besideAt(1)).toBe(TWENTY[4]);
    act(() => void now().step("back"));
    expect(now().peek?.path).toBe(TWENTY[3]);
    list.unmount();
  });
});

describe("the room a side peek takes", () => {
  it("leaves the view its own, and lies over it where there is too little for both", () => {
    expect(fitPeek(600, 1400)).toEqual({ width: 600, over: false });
    expect(fitPeek(900, 1000)).toEqual({ width: 660, over: false });
    expect(fitPeek(600, 640)).toEqual({ width: 600, over: true });
    expect(fitPeek(600, 500)).toEqual({ width: 500, over: true });
  });
});
