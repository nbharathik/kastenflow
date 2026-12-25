import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { FromEarlier, useEarlier } from "./FromEarlier";

const page = (name: string, over: Partial<NoteMeta> = {}): NoteMeta => ({
  path: `library/${name}.md`,
  id: null,
  title: name,
  kind: "page",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags: [],
  modified: new Date(2025, 2, 3).getTime(),
  created: "2025-03-03",
  updated: "2025-03-03",
  excerpt: `Words of ${name}.`,
  words: 120,
  props: {},
  locked: false,
  ...over,
});
const openPath = vi.fn();
const card = () => screen.queryByRole("region", { name: "From earlier" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 15, 10) });
  localStorage.clear();
  openPath.mockClear();
  useEarlier.setState({ held: {} });
  useWorkspace.setState({ client: null, ready: true, notes: [], recent: [], ...derive(initialLayout()), openPath });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Home's From earlier", () => {
  it("shows a page of this day in a past year, and opens it", () => {
    useWorkspace.setState({ notes: [page("Old"), page("Trip", { created: "2023-10-15" })] });
    render(<FromEarlier />);
    expect(card()!.textContent).toContain("Words of Trip.");
    expect(card()!.textContent).toContain("3 years ago today");
    fireEvent.click(screen.getByRole("button", { name: /Trip/ }));
    expect(openPath.mock.calls[0]![0]).toBe("library/Trip.md");
  });

  it("shows the next one with Another, and that one again after a restart", () => {
    useWorkspace.setState({ notes: [page("Trip", { created: "2023-10-15" }), page("Old")] });
    render(<FromEarlier />);
    fireEvent.click(screen.getByRole("button", { name: "Another" }));
    expect(card()!.textContent).toContain("Words of Old.");
    expect(Object.values(JSON.parse(localStorage.getItem("kasten.home-earlier")!) as Record<string, { at: string }>)[0]!.at).toBe("library/Old.md");
    cleanup();
    render(<FromEarlier />);
    expect(card()!.textContent).toContain("Words of Old.");
  });

  it("stays as it is when something else is saved, and moves on at midnight", () => {
    const notes = [page("Trip", { created: "2023-10-15" }), page("Old")];
    useWorkspace.setState({ notes });
    render(<FromEarlier />);
    act(() => useWorkspace.setState({ notes: [...notes, page("Newer", { created: "2025-10-15" })], recent: ["library/Trip.md"] }));
    expect(card()!.textContent).toContain("Words of Trip.");
    vi.setSystemTime(new Date(2026, 9, 16, 0, 1));
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(card()!.textContent).not.toContain("Words of Trip.");
  });

  it("gives way to the next when it goes to the trash", () => {
    const notes = [page("Trip", { created: "2023-10-15" }), page("Old")];
    useWorkspace.setState({ notes });
    render(<FromEarlier />);
    act(() => useWorkspace.setState({ notes: [notes[1]!] }));
    expect(card()!.textContent).toContain("Words of Old.");
    expect(screen.queryByRole("button", { name: "Another" })).toBeNull();
  });

  it("draws nothing when there is nothing to show", () => {
    const { container } = render(<FromEarlier />);
    expect(container.childNodes).toHaveLength(0);
  });
});
