// Settings → Browser: the search engines and favourite sites a person adds.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BrowserSettings } from "./BrowserSettings";
import { resetBrowserPrefs, useBrowserPrefs } from "./prefs";

beforeEach(() => {
  localStorage.clear();
  resetBrowserPrefs();
  render(<BrowserSettings />);
});
afterEach(cleanup);

const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const add = (what: string, name: string, url: string) => {
  fireEvent.change(field(`${what} name`), { target: { value: name } });
  fireEvent.change(field(`${what} address`), { target: { value: url } });
  fireEvent.submit(field(`${what} name`).form!);
};

describe("Settings → Browser", () => {
  it("adds a site by its bare address, and gives the focus back to the form after a removal", () => {
    add("Favourite", "", "www.example.com/news");
    expect(useBrowserPrefs.getState().favourites).toEqual([{ title: "example.com/news", url: "https://www.example.com/news" }]);
    expect(field("Favourite address").value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Remove example.com/news" }));
    expect(useBrowserPrefs.getState().favourites).toEqual([]);
    expect(document.activeElement).toBe(field("Favourite name"));
    add("Favourite", "Words", "not an address");
    expect(useBrowserPrefs.getState().favourites).toEqual([]);
  });

  it("goes back to the first engine when the one in use is removed, and takes no name twice", () => {
    add("Engine", "Mine", "find.example.com/?q=%s");
    fireEvent.change(screen.getByRole("combobox", { name: "Search engine" }), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Mine" }));
    expect(useBrowserPrefs.getState()).toMatchObject({ engine: "Google", custom: [] });
    add("Engine", "google", "https://find.example.com/?q=%s");
    expect(useBrowserPrefs.getState().custom).toEqual([]);
    expect(screen.getByText(/google is in the list already/)).toBeTruthy();
  });
});
