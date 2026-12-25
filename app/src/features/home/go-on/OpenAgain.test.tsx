import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const tab = (view: string, path?: string) => ({ place: { view, path }, pinned: false });
const resumeSet = vi.hoisted(() => vi.fn());
const earlier = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("../../workspace/workspaces", () => ({ resumeSet }));
vi.mock("../../workspace/earlier", () => ({ earlierTabs: () => earlier.list }));
vi.mock("../../../shell/tab-face", () => ({ useTabFace: () => (place: { path?: string }) => ({ title: place.path ?? "Home" }) }));

import { OpenAgain } from "./OpenAgain";

afterEach(cleanup);

describe("the last sitting on Home", () => {
  it("names a few of its tabs and opens them all", () => {
    const set = { name: "Earlier", tabs: [tab("home"), tab("page", "A"), tab("page", "B"), tab("page", "C"), tab("page", "D")] };
    earlier.list = [{ when: Date.now(), set: { name: "Earlier", tabs: [tab("home"), tab("page", "Alone")] } }, { when: Date.now() - 1, set }];
    render(<OpenAgain />);
    fireEvent.click(screen.getByRole("button", { name: /Open again: A, B, C and 1 more/ }));
    expect(resumeSet).toHaveBeenCalledWith(set);
  });

  it("is not there with nothing to open again", () => {
    earlier.list = [];
    expect(render(<OpenAgain />).container.textContent).toBe("");
  });
});
