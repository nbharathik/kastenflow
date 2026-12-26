// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import SlideWidget from "./SlideWidget";

afterEach(cleanup);

const CALC = "box: Sums\n- slider: Price\n  value: 20\n- field: Count\n  value: 2\n- sum: Total\n  formula: price * count\n";

it("works out its sums while it is presented, and starts again from the page's words when they change", () => {
  const view = render(<SlideWidget source={CALC} live width={1120} height={400} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "35" } });
  expect(screen.getByText("70")).toBeTruthy();
  view.rerender(<SlideWidget source={CALC.replace("value: 2\n-", "value: 3\n-")} live width={1120} height={400} />);
  expect(screen.getByText("60")).toBeTruthy();
});

it("is only to look at anywhere else", () => {
  render(<SlideWidget source={CALC} live={false} width={300} height={200} />);
  expect(screen.getByRole<HTMLInputElement>("slider").disabled).toBe(true);
});
