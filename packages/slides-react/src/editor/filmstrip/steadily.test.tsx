import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { useSteadily } from "./steadily.ts";

afterEach(cleanup);

it("draws a few at a time, in the order given, until all are drawn, and lets go of what is not wanted", () => {
  const goes: string[] = [];
  const { result, rerender } = renderHook(
    ({ wanted }) => {
      const now = useSteadily(wanted);
      const said = [...now].join("");
      if (goes.at(-1) !== said) goes.push(said);
      return now;
    },
    { initialProps: { wanted: ["c", "d", "a", "b", "e"] } },
  );
  act(() => {});
  expect(goes).toEqual(["cd", "cdab", "cdabe"]);
  rerender({ wanted: ["e", "f"] });
  expect([...result.current]).toEqual(["e", "f"]);
});

it("draws one new slide at once", () => {
  const { result, rerender } = renderHook(({ wanted }) => useSteadily(wanted), { initialProps: { wanted: ["a"] } });
  rerender({ wanted: ["a", "new"] });
  expect(result.current.has("new")).toBe(true);
});
