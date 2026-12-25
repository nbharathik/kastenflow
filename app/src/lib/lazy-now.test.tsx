import { act, cleanup, render, screen } from "@testing-library/react";
import { Component, Suspense, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { lazyNow } from "./lazy-now";

const Hello = ({ name }: { name: string }) => <p>Hello {name}</p>;

afterEach(cleanup);

it("draws in the same moment once its code is here, and fetches it once", async () => {
  const fetch = vi.fn(() => Promise.resolve(Hello));
  const Late = lazyNow(fetch);
  expect(Late.ready()).toBe(false);
  await Promise.all([Late.load(), Late.load()]);
  expect(fetch).toHaveBeenCalledTimes(1);
  // No placeholder for even a moment: nothing is awaited between this and the look.
  render(<Late name="Ada" />, { wrapper: ({ children }) => <Suspense fallback="Waiting">{children}</Suspense> });
  expect(screen.getByText("Hello Ada")).toBeTruthy();
});

it("shows the placeholder until its code comes, and tries again after a failure", async () => {
  const fetch = vi.fn<() => Promise<typeof Hello>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(Hello);
  const Late = lazyNow(fetch);
  await expect(Late.load()).rejects.toThrow("offline");
  render(<Suspense fallback={<p>Waiting</p>}><Late name="Ada" /></Suspense>);
  expect(screen.getByText("Waiting")).toBeTruthy();
  await act(async () => {});
  expect(await screen.findByText("Hello Ada")).toBeTruthy();
});

class Caught extends Component<{ children: ReactNode }, { why: string | null }> {
  override state = { why: null };
  static getDerivedStateFromError = (err: Error) => ({ why: err.message });
  override render() {
    return this.state.why ?? this.props.children;
  }
}

it("says that its code could not be loaded, and does not ask for ever", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn<() => Promise<typeof Hello>>(() => Promise.reject(new Error("offline")));
  const Late = lazyNow(fetch);
  render(<Caught><Suspense fallback="Waiting"><Late name="Ada" /></Suspense></Caught>);
  expect(await screen.findByText("offline")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});
