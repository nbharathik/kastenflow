// What a press opens loads after the window: a press before it is there still
// works, one after it shows at once, and a failed load can be tried again.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../features/workspace/store";
import { later, laterPart } from "./later";

afterEach(cleanup);

const Panel = ({ name }: { name: string }) => <p>Panel of {name}</p>;

describe("a part that loads later", () => {
  it("shows what stands in for it until it is there, and then shows at once", async () => {
    const load = vi.fn(async () => Panel);
    const Part = laterPart(load);
    expect(load).not.toHaveBeenCalled();
    render(<Part name="tags" waiting={<p>Not yet</p>} />);
    expect(screen.getByText("Not yet")).toBeTruthy();
    expect(await screen.findByText("Panel of tags")).toBeTruthy();
    cleanup();
    render(<Part name="days" />);
    expect(screen.getByText("Panel of days")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("says that a load failed, and loads when tried again", async () => {
    const toast = vi.spyOn(useWorkspace.getState(), "toast").mockImplementation(() => {});
    const load = vi.fn(async () => Panel).mockRejectedValueOnce(new Error("gone"));
    const Part = laterPart(load);
    render(<Part name="tags" />);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [, options] = toast.mock.calls[0] as unknown as [string, { again(): void }];
    act(() => options.again());
    expect(await screen.findByText("Panel of tags")).toBeTruthy();
    toast.mockRestore();
  });

  it("is not fetched where it is not wanted, and is drawn when another one fetched it", async () => {
    const load = vi.fn(async () => ({ word: "here" }));
    const code = later(load);
    function Word() {
      return <button type="button">{code.useCode(false)?.word ?? "away"}</button>;
    }
    render(<Word />);
    fireEvent.click(screen.getByText("away"));
    expect(load).not.toHaveBeenCalled();
    await act(() => code.fetch());
    expect(screen.getByText("here")).toBeTruthy();
  });
});
