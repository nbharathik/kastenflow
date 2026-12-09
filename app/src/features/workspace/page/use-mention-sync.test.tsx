// The mentions of the open pages are redrawn once for the window, however many
// pages are open, and a change to the notes names only the pages that changed.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import { useDecks } from "../../slides/store";
import { useWorkspace } from "../store";
import { changedNotes, useMentionSync } from "./use-mention-sync";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("../../pages/editor/blocks/wikilink-view", () => ({ refreshMentions: refresh }));

const note = (path: string, title: string): NoteMeta => ({ path, title }) as NoteMeta;

function Page() {
  useMentionSync();
  return null;
}

afterEach(() => {
  cleanup();
  refresh.mockClear();
});

describe("redrawing mentions", () => {
  it("names the notes that were added, changed or taken out, and no others", () => {
    const a = note("a.md", "A");
    const b = note("b.md", "B");
    expect([...changedNotes([a, b], [a, b])]).toEqual([]);
    const b2 = note("b.md", "Bee");
    expect([...changedNotes([a, b], [a, b2])].sort()).toEqual(["B", "Bee", "b.md"]);
    expect([...changedNotes([a, b], [a])].sort()).toEqual(["B", "b.md"]);
    expect([...changedNotes([a], [a, b])].sort()).toEqual(["B", "b.md"]);
  });

  it("is one watch however many pages are open, and ends with the last page", () => {
    const a = note("a.md", "A");
    const b = note("b.md", "B");
    useWorkspace.setState({ notes: [a, b] });
    const first = render(<Page />);
    const second = render(<Page />);
    act(() => useWorkspace.setState({ notes: [a, note("b.md", "Bee")] }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect([...refresh.mock.calls[0]![0].paths].sort()).toEqual(["B", "Bee", "b.md"]);
    // The decks' list, which the pages did not watch before, redraws every mention.
    act(() => useDecks.setState({ list: [] }));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(refresh.mock.calls[1]).toEqual([]);
    first.unmount();
    act(() => useWorkspace.setState({ notes: [a] }));
    expect(refresh).toHaveBeenCalledTimes(3);
    second.unmount();
    act(() => useWorkspace.setState({ notes: [a, b] }));
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});
