import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { DeckNotesPanel } from "./DeckNotesPanel";

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe("the deck notes panel", () => {
  it("says so when the notes could not be made, and tries again on request", async () => {
    const create = vi.fn(() => Promise.resolve(null));
    useWorkspace.setState({ notes: [], client: {}, create } as never);
    render(<DeckNotesPanel deckPath="projects/a/plan.slides" deckTitle="Plan" />);
    expect(await screen.findByText("The notes could not be made.")).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("The notes could not be made.");
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("shows a thrown error with the same way to try again", async () => {
    const create = vi.fn(() => Promise.reject(new Error("The disk is full")));
    useWorkspace.setState({ notes: [], client: {}, create } as never);
    render(<DeckNotesPanel deckPath="projects/a/plan.slides" deckTitle="Plan" />);
    expect(await screen.findByText("The disk is full")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
