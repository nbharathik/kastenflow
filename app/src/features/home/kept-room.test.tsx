// The room each part of Home had last time, kept until it is read: for Home
// and for a part that stands alone in a page.

import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useTaskRows } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";
import { useKeptRoom } from "./kept-room";

const KEY = "kasten.home-room";
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;

function Part({ id }: { id: string }) {
  const root = useRef<HTMLDivElement>(null);
  const { room, settled } = useKeptRoom(root);
  return (
    <div ref={root}>
      <div data-section={id} data-room={room[id] ?? ""} data-settled={settled} />
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(120);
  useWorkspace.setState({ ready: true });
  useTaskRows.setState({ rows: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("holds the height a part had until everything is read, and then lets it go", () => {
  localStorage.setItem(KEY, JSON.stringify({ inbox: 90 }));
  const { container } = render(<Part id="inbox" />);
  const part = container.querySelector<HTMLElement>("[data-section]")!;
  expect(part.dataset).toMatchObject({ room: "90", settled: "false" });
  act(() => void vi.advanceTimersByTime(700));
  expect(part.dataset).toMatchObject({ room: "", settled: "true" });
  act(() => void vi.advanceTimersByTime(700));
  expect(kept()).toEqual({ inbox: 120 });
});

it("keeps what the other parts had when one of them stands alone in a page", () => {
  localStorage.setItem(KEY, JSON.stringify({ inbox: 90, projects: 300 }));
  const { unmount } = render(<Part id="inbox" />);
  act(() => void vi.advanceTimersByTime(700));
  unmount();
  expect(kept()).toEqual({ inbox: 120, projects: 300 });
});
