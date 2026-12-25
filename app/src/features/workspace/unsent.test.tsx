// Words begun and not sent are there again when their box is.

import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { useWorkspace } from "./store";
import { useUnsent } from "./unsent";

const first = useWorkspace.getState().client;
afterEach(() => useWorkspace.setState({ client: first }));

it("keeps what was written for the next box of that name, and only for it", () => {
  const box = renderHook(() => useUnsent("thought"));
  act(() => box.result.current[1]("half a"));
  box.unmount();
  expect(renderHook(() => useUnsent("other")).result.current[0]).toBe("");
  expect(renderHook(() => useUnsent("thought")).result.current[0]).toBe("half a");
});

it("forgets words that are sent after the box closed", () => {
  const box = renderHook(() => useUnsent("sent"));
  act(() => box.result.current[1]("a to-do"));
  const write = box.result.current[1];
  box.unmount();
  write("");
  expect(renderHook(() => useUnsent("sent")).result.current[0]).toBe("");
});

it("takes the words along when the box is for something else", () => {
  const box = renderHook(({ key }) => useUnsent(key), { initialProps: { key: "to one" } });
  act(() => box.result.current[1]("words"));
  box.rerender({ key: "to two" });
  box.unmount();
  expect(renderHook(() => useUnsent("to one")).result.current[0]).toBe("");
  expect(renderHook(() => useUnsent("to two")).result.current[0]).toBe("words");
});

it("shows no words of one vault in another", () => {
  useWorkspace.setState({ client: {} as never });
  const box = renderHook(() => useUnsent("secret"));
  act(() => box.result.current[1]("mine"));
  box.unmount();
  useWorkspace.setState({ client: {} as never });
  expect(renderHook(() => useUnsent("secret")).result.current[0]).toBe("");
});
