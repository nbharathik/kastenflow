import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountDialogs } from "./test-kit.tsx";

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });

describe("Save as a web page", () => {
  it("leaves the speaker notes out unless the switch is turned on", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "web" });
    act(() => void (kit.ui.actions = { exportAs }));
    expect((screen.getByRole("checkbox", { name: "Speaker notes in the page" }) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(button("Save"));
    expect(exportAs).toHaveBeenCalledWith("html", { notes: false });
    expect(kit.ui.state.dialog).toBeNull();
  });

  it("puts the notes in when asked", async () => {
    const exportAs = vi.fn();
    const kit = await mountDialogs({ dialog: "web" });
    act(() => void (kit.ui.actions = { exportAs }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Speaker notes in the page" }));
    fireEvent.click(button("Save"));
    expect(exportAs).toHaveBeenCalledWith("html", { notes: true });
  });

  it("cannot save where the host cannot, and can be cancelled", async () => {
    const kit = await mountDialogs({ dialog: "web" });
    expect(button("Save").hasAttribute("disabled")).toBe(true);
    fireEvent.click(button("Cancel"));
    expect(kit.ui.state.dialog).toBeNull();
  });
});
