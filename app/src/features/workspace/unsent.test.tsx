// Words begun and not sent are there again when their box is.

import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it } from "vitest";

import { PlaceContext } from "./place-state";
import { useWorkspace } from "./store";
import { useUnsent, useUnsentAt } from "./unsent";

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

it("opens the field again for a title half written, and not for an empty one", () => {
  const wrapper = ({ children }: { children: ReactNode }) => <PlaceContext value="a view">{children}</PlaceContext>;
  const field = (words: string) => renderHook(() => useUnsentAt<string>("field", words), { wrapper });
  const first = field("");
  act(() => first.result.current[1]("a group"));
  expect(first.result.current).toMatchObject(["a group", expect.any(Function), false]);
  first.unmount();
  const empty = field("");
  expect(empty.result.current[0]).toBeNull();
  empty.unmount();
  const half = field("half a");
  expect(half.result.current).toMatchObject(["a group", expect.any(Function), true]);
  act(() => half.result.current[1](null));
  expect(half.result.current[0]).toBeNull();
});
