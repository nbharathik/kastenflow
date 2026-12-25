import { cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it } from "vitest";

import { useFocusAfterPane } from "./pane-focus";

afterEach(cleanup);

function Row({ ids, inUse }: { ids: string[]; inUse: string }) {
  const row = useRef<HTMLDivElement>(null);
  useFocusAfterPane(row, ids.join(" "), inUse);
  return (
    <div ref={row}>
      {ids.map((id) => (
        <section key={id} data-pane-id={id}>
          <div data-scroll-root="" data-testid={id}>
            <button type="button">In {id}</button>
          </div>
        </section>
      ))}
    </div>
  );
}

it("gives the focus of a closed pane to the one that is left, and takes it from nobody", () => {
  const { rerender } = render(<Row ids={["a", "b"]} inUse="b" />);
  screen.getByText("In b").focus();
  rerender(<Row ids={["a"]} inUse="a" />);
  expect(document.activeElement).toBe(screen.getByTestId("a"));

  rerender(<Row ids={["a", "c"]} inUse="c" />);
  screen.getByText("In a").focus();
  rerender(<Row ids={["a"]} inUse="a" />);
  expect(document.activeElement).toBe(screen.getByText("In a"));
});
