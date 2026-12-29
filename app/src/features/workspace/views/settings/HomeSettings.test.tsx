// Settings → Home: a switch for each section of the Home page, kept as the
// same choice Customize on Home makes.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HOME_DEFAULT, HOME_SECTIONS, homeSections } from "../../../home/sections";
import { usePrefs } from "../../prefs";
import { HomeSettings } from "./HomeSettings";
import { GroupPage } from "./SettingsPage";

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ homeSections: null });
});
afterEach(cleanup);

const toggle = (label: string) => screen.getByRole("switch", { name: label }) as HTMLInputElement;

describe("Settings → Home", () => {
  it("has a switch for every section, on for the ones Home starts with", () => {
    render(<HomeSettings />);
    expect(screen.getAllByRole("switch")).toHaveLength(HOME_SECTIONS.length);
    for (const section of HOME_SECTIONS) expect(toggle(section.label).checked, section.label).toBe(HOME_DEFAULT.includes(section.id));
  });

  it("takes a section off Home and puts it back, as the usual choice once it is as it was", () => {
    render(<HomeSettings />);
    const first = HOME_SECTIONS.find((s) => HOME_DEFAULT.includes(s.id))!;
    fireEvent.click(toggle(first.label));
    expect(toggle(first.label).checked).toBe(false);
    expect(homeSections(usePrefs.getState().homeSections)).not.toContain(first.id);
    // The dot and the way back show for a setting that is not the usual.
    fireEvent.click(screen.getByRole("button", { name: `Reset ${first.label}` }));
    expect(toggle(first.label).checked).toBe(true);
    expect(usePrefs.getState().homeSections).toBeNull();
  });

  it("goes back to the usual sections and order with the group", async () => {
    usePrefs.setState({ homeSections: [...HOME_DEFAULT].reverse() });
    render(<GroupPage group="sidebar" flash={null} open={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Reset this group" }));
    expect(within(screen.getByRole("dialog")).getByText("The order of Home’s sections")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Reset" })));
    await waitFor(() => expect(usePrefs.getState().homeSections).toBeNull());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reset this group" })).toBeNull());
  });
});
