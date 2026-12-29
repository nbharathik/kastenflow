import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readyToType } from "./ready-to-type";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  // Ends what still waits.
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function page(): HTMLTextAreaElement {
  document.body.innerHTML = `<textarea class="kasten-page-title"></textarea><button>Other</button>`;
  return document.querySelector("textarea")!;
}

it("waits for a page that opens slowly", () => {
  readyToType();
  vi.advanceTimersByTime(10_000);
  const title = page();
  vi.advanceTimersByTime(100);
  expect(document.activeElement).toBe(title);
});

it("has the page again when it is drawn once more", () => {
  readyToType();
  page();
  vi.advanceTimersByTime(100);
  const title = page();
  vi.advanceTimersByTime(100);
  expect(document.activeElement).toBe(title);
});

it.each(["pointerdown", "keydown"])("stops at a %s elsewhere", (type) => {
  readyToType();
  vi.advanceTimersByTime(500);
  document.body.dispatchEvent(new Event(type, { bubbles: true }));
  const title = page();
  vi.advanceTimersByTime(10_000);
  expect(document.activeElement).not.toBe(title);
});
