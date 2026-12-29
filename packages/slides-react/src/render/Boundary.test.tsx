import type { Slide } from "@kasten-slides/wasm";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type JSX, lazy } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Boundary, LaterPart, SlideBoundary } from "./Boundary.tsx";

// React says every error it catches on the console, which is where the log takes it from.
let said: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  said = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  said.mockRestore();
});

function Fragile({ broken }: { broken: boolean }): JSX.Element {
  if (broken) throw new Error("no such chart");
  return <p>Drawn</p>;
}

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });

describe("a slide that throws", () => {
  it("is a page that says so, the others stay, and the error is still said", () => {
    const size = { w: 960, h: 720 };
    render(
      <>
        <SlideBoundary size={size} on={[slide("a")]}>
          <Fragile broken />
        </SlideBoundary>
        <SlideBoundary size={size} on={[slide("b")]}>
          <Fragile broken={false} />
        </SlideBoundary>
      </>,
    );
    const page = screen.getByText("This slide could not be drawn.");
    expect([page.style.width, page.style.height]).toEqual(["960px", "720px"]);
    expect(screen.getByText("Drawn")).toBeTruthy();
    expect(said).toHaveBeenCalled();
  });

  it("is drawn again when the slide is another, or was edited, and not before", () => {
    const size = { w: 960, h: 540 };
    const [before, after] = [slide("a"), slide("a")];
    const drawn = (on: Slide, broken: boolean) => (
      <SlideBoundary size={size} on={[on]}>
        <Fragile broken={broken} />
      </SlideBoundary>
    );
    const { rerender } = render(drawn(before, true));
    rerender(drawn(before, false));
    expect(screen.queryByText("Drawn")).toBeNull();
    rerender(drawn(after, false));
    expect(screen.getByText("Drawn")).toBeTruthy();
  });
});

describe("a part that throws", () => {
  it("can be tried again from what stands in its place", () => {
    let broken = true;
    const Part = () => <Fragile broken={broken} />;
    render(
      <Boundary
        fallback={(error, again) => (
          <button type="button" onClick={again}>
            {(error as Error).message}
          </button>
        )}
      >
        <Part />
      </Boundary>,
    );
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "no such chart" }));
    expect(screen.getByText("Drawn")).toBeTruthy();
  });

  it("that comes later leaves its place empty when it cannot be fetched", async () => {
    const Missing = lazy(() => Promise.reject(new Error("no network")));
    const { container } = render(
      <div>
        <p>The view</p>
        <LaterPart on={[]}>
          <Missing />
        </LaterPart>
      </div>,
    );
    await vi.waitFor(() => expect(said).toHaveBeenCalled());
    expect(container.textContent).toBe("The view");
  });
});
