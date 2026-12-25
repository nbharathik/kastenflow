// A smart page's settings: the page follows what is typed, one change is kept
// once, and Undo puts the value back that was there before.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PageSetting } from "../../lib/vault/smart-types";
import { undoLast } from "../workspace/undo";
import { SettingsPanel, typedValue } from "./SettingsPanel";
import { FakeBackend } from "./test-support/fake-frame";
import { useSettings } from "./use-settings";

const setting = (part: Partial<PageSetting>): PageSetting => ({ key: "tag", label: "Notes tagged", type: "tag", options: [], min: null, max: null, default: "book", value: "book", ...part });

function mount(list: PageSetting[], backend = new FakeBackend()) {
  const told = vi.fn();
  function Host() {
    const settings = useSettings("library/books.md", list, backend);
    told(settings.values);
    return <SettingsPanel settings={settings} />;
  }
  render(<Host />);
  return { backend, told };
}

afterEach(cleanup);

describe("a setting", () => {
  it("is shown in the page with each letter, kept once when the field is left, and taken back by Undo", async () => {
    const { backend, told } = mount([setting({})]);
    const field = screen.getByLabelText("Notes tagged");
    fireEvent.change(field, { target: { value: "#fil" } });
    fireEvent.change(field, { target: { value: "#film" } });
    expect(told).toHaveBeenLastCalledWith({ tag: "film" });
    expect(backend.settingsKept).toEqual([]);
    fireEvent.blur(field);
    await waitFor(() => expect(backend.settingsKept).toEqual([["tag", "film"]]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await undoLast();
    // The default is not written down.
    expect(backend.settingsKept).toEqual([["tag", "film"], ["tag", null]]);
    await waitFor(() => expect(told).toHaveBeenLastCalledWith({ tag: "book" }));
  });

  it("goes back to what it was when the app does not keep it", async () => {
    const backend = new FakeBackend();
    backend.setSetting = () => Promise.reject(new Error("The page is locked."));
    const { told } = mount([setting({ key: "past", label: "Show days gone by", type: "toggle", default: false, value: false })], backend);
    fireEvent.click(screen.getByRole("switch", { name: "Show days gone by" }));
    expect(told).toHaveBeenLastCalledWith({ past: true });
    await waitFor(() => expect(told).toHaveBeenLastCalledWith({ past: false }));
  });

  it("holds a number to its limits and leaves alone what is none", () => {
    const number = { type: "number", min: 1, max: 60 } as const;
    expect([typedValue(number, "90"), typedValue(number, "0"), typedValue(number, ""), typedValue(number, "x")]).toEqual([60, 1, null, null]);
    expect(typedValue({ type: "text", min: null, max: null }, "")).toBe("");
  });
});
