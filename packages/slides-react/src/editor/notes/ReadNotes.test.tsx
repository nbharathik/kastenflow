import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import type { AloudHost, NotesToRead } from "../host.ts";
import { ReadNotes, notesFrom } from "./ReadNotes.tsx";

afterEach(cleanup);

it("goes to the next slide that has notes and is shown", () => {
  const slides = [{ id: "a", notes: "One" }, { id: "b", notes: " " }, { id: "c", notes: "Left out", hidden: true }, { id: "d", notes: "Four" }];
  expect(notesFrom(slides, "a", false)).toEqual({ id: "a", label: "Slide 1", markdown: "One" });
  expect(notesFrom(slides, "a", true)?.id).toBe("d");
  expect(notesFrom(slides, "d", true)).toBeNull();
  // The slide in front is read even when the talk leaves it out.
  expect(notesFrom(slides, "c", false)?.id).toBe("c");
});

it("reads the slide in front, moves on with the slides, and stops with the notes", async () => {
  const { session } = await openDeck({ slides: 3 });
  const ids = idsOf(session);
  const listeners = new Set<() => void>();
  const hear = () => listeners.forEach((on) => on());
  const now = { ready: false, reading: false };
  const read = vi.fn<AloudHost["read"]>(() => {
    now.reading = true;
    hear();
  });
  const stop = vi.fn();
  session.host.aloud = { ready: () => now.ready, reading: () => now.reading, watch: (on) => (listeners.add(on), () => void listeners.delete(on)), read, stop };
  act(() => {
    session.slides.setNotes("First.", ids[0]);
    session.slides.setNotes("Third.", ids[2]);
    session.selectSlides([ids[0]!], ids[0]!);
  });
  const view = render(<ReadNotes session={session} />);
  expect(screen.queryByRole("button")).toBeNull();
  act(() => {
    now.ready = true;
    hear();
  });
  fireEvent.click(screen.getByRole("button", { name: /Read the notes aloud/ }));
  expect(read.mock.calls[0]![0]).toMatchObject({ label: "Slide 1", markdown: "First." });
  let next: NotesToRead | null = null;
  act(() => void (next = read.mock.calls[0]![1]()));
  expect(next).toMatchObject({ label: "Slide 3", markdown: "Third." });
  expect(session.getSnapshot().slideId).toBe(ids[2]);
  expect(read.mock.calls[0]![1]()).toBeNull();
  expect(screen.getByRole("button", { name: "Stop reading" })).toBeTruthy();
  view.unmount();
  expect(stop).toHaveBeenCalled();
});
