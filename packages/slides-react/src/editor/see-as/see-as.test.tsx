import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { runCommand } from "../commands/index.ts";
import { openDeck } from "../filmstrip/test-support.ts";
import type { EditorUi } from "../ui-state.ts";
import { SeeAs } from "./SeeAs.tsx";
import { seeAsItems } from "./items.ts";
import { seenAs } from "./see-as.ts";

afterEach(cleanup);

function Stage({ ui }: { ui: EditorUi }) {
  const slide = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={slide} data-testid="slide" />
      <SeeAs ui={ui} slide={slide} slideWidth={960} />
    </div>
  );
}

describe("See it as…", () => {
  it("lays a look over the slide, says so, and takes it off with the cross; the deck is not touched", async () => {
    const { session, ui } = await openDeck({ slides: 1 });
    const before = session.state.revision;
    render(<Stage ui={ui} />);
    await act(() => runCommand("view.see-as.deuteranopia", { session, ui }));
    expect(screen.getByTestId("slide").style.filter).toContain("url(");
    expect(screen.getByRole("status").textContent).toBe("Seen with green-blind eyes");
    expect(seeAsItems({ session, ui }).filter((row) => row.checked).map((row) => row.label)).toEqual(["With green-blind eyes"]);
    fireEvent.click(screen.getByRole("button", { name: "See the slide as it is" }));
    expect(screen.getByTestId("slide").style.filter).toBe("");
    expect(screen.getByRole("status").textContent).toBe("");
    expect(session.state.revision).toBe(before);
  });

  it("is a small slide from the back row, which gives the zoom back; another zoom ends it", async () => {
    const { session, ui } = await openDeck({ slides: 1 });
    await runCommand("view.see-as.back-row", { session, ui });
    expect(ui.state.zoom).toBeLessThan(0.5);
    await runCommand("view.see-as.grey", { session, ui });
    expect(ui.state.zoom).toBe("fit");
    await runCommand("view.see-as.back-row", { session, ui });
    ui.setZoom(1);
    expect(seenAs(ui)).toBeNull();
    expect(ui.state.zoom).toBe(1);
  });
});
