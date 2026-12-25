import { act, cleanup, render, screen } from "@testing-library/react";
import { Suspense, useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { readyLazy } from "./ready-lazy";

afterEach(cleanup);

function Counter({ step }: { step: number }) {
  const [start] = useState(step);
  return <p>{`from ${start} to ${step}`}</p>;
}

it("draws a view whose code is there at once, with nothing in its place first", async () => {
  const { View, load } = readyLazy(async () => Counter);
  await load();
  render(<Suspense fallback="waiting"><View step={1} /></Suspense>);
  expect(screen.getByText("from 1 to 1")).toBeTruthy();
});

it("keeps the view it loaded when it is drawn again", async () => {
  const load = vi.fn(async () => Counter);
  const { View } = readyLazy(load);
  const view = render(<Suspense fallback="waiting"><View step={1} /></Suspense>);
  expect(screen.getByText("waiting")).toBeTruthy();
  await act(async () => {});
  view.rerender(<Suspense fallback="waiting"><View step={2} /></Suspense>);
  expect(screen.getByText("from 1 to 2")).toBeTruthy();
  expect(load).toHaveBeenCalledOnce();
});
