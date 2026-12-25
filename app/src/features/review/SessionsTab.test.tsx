// A session asked for from elsewhere ("See in History") opens once for each time it is asked for,
// and the mark of a trusted one goes by itself.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { SessionInfo } from "../../lib/vault/types";
import { SessionsTab, type SessionFocus } from "./SessionsTab";

beforeAll(() => void (Element.prototype.scrollIntoView = vi.fn()));
afterEach(cleanup);

const RUN: SessionInfo = { id: "S1", client: "claude-code", started: 1, last: 2, commits: 2, undone: false };

it("stays folded when its tab is shown again, and opens when it is asked for once more", () => {
  const tab = (mode: "visible" | "hidden", focus: SessionFocus) => (
    <Activity mode={mode}>
      <SessionsTab sessions={[RUN]} commits={[]} onChanged={async () => {}} focus={focus} />
    </Activity>
  );
  const first = { id: "S1", at: 1 };
  const view = render(tab("visible", first));
  const open = () => screen.getByRole("button", { expanded: true });
  expect(open()).toBeTruthy();
  fireEvent.click(open());
  view.rerender(tab("hidden", first));
  view.rerender(tab("visible", first));
  expect(screen.queryByRole("button", { expanded: true })).toBeNull();
  view.rerender(tab("visible", { id: "S1", at: 2 }));
  expect(open()).toBeTruthy();
});

it("takes the mark away the moment the trust has run out, with no new read", () => {
  vi.useFakeTimers();
  try {
    const trusted = { ...RUN, trustedUntil: Date.now() + 60_000 };
    render(<SessionsTab sessions={[trusted]} commits={[]} onChanged={async () => {}} focus={{ id: "S1", at: 1 }} />);
    act(() => void vi.advanceTimersByTime(59_000));
    expect(screen.getByText(/^Trusted until/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop trusting" })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1_000));
    expect(screen.queryByText(/^Trusted until/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop trusting" })).toBeNull();
    // Nothing is left ticking for it.
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
