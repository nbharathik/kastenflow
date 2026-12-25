import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ViewBoundary } from "../ui/ViewBoundary";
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
  render(<Late name="Ada" waiting="Waiting" />);
  expect(screen.getByText("Hello Ada")).toBeTruthy();
});

it("shows the placeholder until its code comes, and tries again after a failure", async () => {
  const fetch = vi.fn<() => Promise<typeof Hello>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(Hello);
  const Late = lazyNow(fetch);
  await expect(Late.load()).rejects.toThrow("offline");
  render(<Late name="Ada" waiting={<p>Waiting</p>} />);
  expect(screen.getByText("Waiting")).toBeTruthy();
  await act(async () => {});
  expect(await screen.findByText("Hello Ada")).toBeTruthy();
});

it("gives a failure to the boundary around it, and fetches again when tried again there", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fetch = vi.fn<() => Promise<typeof Hello>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(Hello);
  const Late = lazyNow(fetch);
  render(<ViewBoundary place="here"><Late name="Ada" /></ViewBoundary>);
  expect(await screen.findByText("offline")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Hello Ada")).toBeTruthy();
  vi.restoreAllMocks();
});
