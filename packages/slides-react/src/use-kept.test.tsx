// What a view keeps while it is hidden. The first part holds React itself to what the hook is built on: if an update changes when effects
// are cleaned up, this fails before a tab comes back broken.

import { act, cleanup, render } from "@testing-library/react";
import { Activity, type ReactNode, StrictMode, useEffect, useInsertionEffect, useLayoutEffect } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useGone, useKept, useNews } from "./use-kept.ts";

afterEach(cleanup);

const tab = (mode: "visible" | "hidden", view: ReactNode) => <Activity mode={mode}>{view}</Activity>;
/** Lets what a hidden view left for later happen. */
const settle = () => act(async () => {});

describe("React", () => {
  it("cleans up plain and layout effects when a view is hidden, and insertion effects only when it is taken away", () => {
    const log: string[] = [];
    const Effects = () => {
      useEffect(() => (log.push("+effect"), () => void log.push("-effect")), []);
      useLayoutEffect(() => (log.push("+layout"), () => void log.push("-layout")), []);
      useInsertionEffect(() => (log.push("+insertion"), () => void log.push("-insertion")), []);
      return null;
    };
    const since = () => log.splice(0).sort();
    const view = render(tab("visible", <Effects />));
    expect(since()).toEqual(["+effect", "+insertion", "+layout"]);
    view.rerender(tab("hidden", <Effects />));
    expect(since()).toEqual(["-effect", "-layout"]);
    view.rerender(tab("visible", <Effects />));
    expect(since()).toEqual(["+effect", "+layout"]);
    view.rerender(tab("hidden", <Effects />));
    since();
    view.rerender(tab("hidden", null));
    expect(since(), "dropped while it was hidden").toEqual(["-insertion"]);
  });
});

describe("useGone", () => {
  it("tells of a view that is closed, or dropped while hidden, once, and of nothing else", async () => {
    let told = 0;
    const View = () => {
      useGone(() => told++);
      return null;
    };
    const closed = render(<StrictMode>{tab("visible", <View />)}</StrictMode>);
    closed.rerender(<StrictMode>{tab("hidden", <View />)}</StrictMode>);
    closed.rerender(<StrictMode>{tab("visible", <View />)}</StrictMode>);
    await settle();
    expect(told).toBe(0);
    closed.unmount();
    // At once, with the view's other cleanups: what follows the closing can count on it.
    expect(told).toBe(1);

    const dropped = render(tab("visible", <View />));
    dropped.rerender(tab("hidden", <View />));
    dropped.unmount();
    await settle();
    expect(told).toBe(2);
  });
});

describe("useKept", () => {
  /** A thing that must be freed, and a view that holds one for each `name`. */
  function setup() {
    const things: { name: string; freed: number; broken: boolean }[] = [];
    const seen: (string | null)[] = [];
    const View = ({ name }: { name: string }) => {
      const thing = useKept(
        () => {
          const made = { name, freed: 0, broken: false };
          things.push(made);
          return made;
        },
        (old) => void old.freed++,
        [name],
        (old) => !old.broken,
      );
      expect(thing?.freed ?? 0, "a view is never drawn with a thing that was freed").toBe(0);
      seen.push(thing?.name ?? null);
      // As a view's own parts do: used again each time the view is shown.
      useEffect(() => {
        if (thing) expect(thing.freed).toBe(0);
      });
      return null;
    };
    return { things, seen, View };
  }

  it("keeps the thing while the view is hidden and frees it once when the view is closed", () => {
    const { things, seen, View } = setup();
    const view = render(<StrictMode>{tab("visible", <View name="a" />)}</StrictMode>);
    expect(seen.at(-1)).toBe("a");
    for (const mode of ["hidden", "visible", "hidden", "visible"] as const) view.rerender(<StrictMode>{tab(mode, <View name="a" />)}</StrictMode>);
    expect(things).toEqual([{ name: "a", freed: 0, broken: false }]);
    view.unmount();
    expect(things.map((thing) => thing.freed)).toEqual([1]);
  });

  it("frees it when the hidden view is dropped", async () => {
    const { things, View } = setup();
    const view = render(tab("visible", <View name="a" />));
    view.rerender(tab("hidden", <View name="a" />));
    view.rerender(tab("hidden", null));
    await settle();
    expect(things.map((thing) => thing.freed)).toEqual([1]);
  });

  it("frees it and makes another when the view turns to another, also while hidden", () => {
    const { things, seen, View } = setup();
    const view = render(tab("visible", <View name="a" />));
    view.rerender(tab("visible", <View name="b" />));
    expect(things.map((thing) => [thing.name, thing.freed])).toEqual([["a", 1], ["b", 0]]);
    expect(seen.at(-1)).toBe("b");
    view.rerender(tab("hidden", <View name="c" />));
    view.rerender(tab("visible", <View name="c" />));
    expect(things.map((thing) => [thing.name, thing.freed])).toEqual([["a", 1], ["b", 1], ["c", 0]]);
    expect(seen.at(-1)).toBe("c");
  });

  it("makes it again when it is no use any more by the time the view is shown", () => {
    const { things, seen, View } = setup();
    const view = render(tab("visible", <View name="a" />));
    view.rerender(tab("hidden", <View name="a" />));
    things[0]!.broken = true;
    view.rerender(tab("visible", <View name="a" />));
    expect(things).toEqual([{ name: "a", freed: 1, broken: true }, { name: "a", freed: 0, broken: false }]);
    expect(seen.at(-1)).toBe("a");
  });
});

describe("useNews", () => {
  it("tells what an effect runs for from the tab only being shown again", () => {
    const log: string[] = [];
    const View = ({ place }: { place: string }) => {
      const isNew = useNews();
      useEffect(() => void log.push(`${place} ${isNew(place)}`), [place]);
      return null;
    };
    const view = render(tab("visible", <View place="a" />));
    view.rerender(tab("hidden", <View place="a" />));
    view.rerender(tab("visible", <View place="a" />));
    view.rerender(tab("visible", <View place="b" />));
    view.rerender(tab("hidden", <View place="c" />));
    view.rerender(tab("visible", <View place="c" />));
    expect(log).toEqual(["a true", "a false", "b true", "c true"]);
  });
});
