// The sidebar has no Captures entry of its own: the capture tag's database is
// reached from the Inbox's triage and the command palette, and while it is open
// the Tag Database's row is the one that shows it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { resetBrowserPrefs, useBrowserPrefs } from "../../features/browser/prefs";
import { capturesPlace } from "../../features/extension/captures";
import { resetExtension, useExtension } from "../../features/extension/store";
import { usePrefs } from "../../features/workspace/prefs";
import { useWorkspace } from "../../features/workspace/store";
import { derive } from "../../features/workspace/store-layout";
import { initialLayout } from "../../features/workspace/tabs";
import type { NoteMeta } from "../../lib/vault/types";
import { useShell } from "../../lib/store";
import { Sidebar } from "../Sidebar";
import { fetchPutOff } from "../../lib/later";

// Fetched while the window rests; here at once, so that a press shows what it opens.
beforeAll(fetchPutOff);

const note = (path: string, tags: string[] = []): NoteMeta => ({
  path,
  id: null,
  title: path.replace(/^.*\//, "").replace(/\.md$/, ""),
  kind: "card",
  icon: null,
  cover: null,
  parent: null,
  project: null,
  tags,
  modified: 0,
  created: null,
  updated: null,
  excerpt: "",
  words: 0,
  props: {},
  locked: false,
});

const sidebar = () => screen.getByRole("navigation", { name: "Sidebar" });
const names = () => [...sidebar().querySelectorAll(".side-view-name")].map((el) => el.textContent);

beforeEach(() => {
  localStorage.clear();
  resetBrowserPrefs();
  useBrowserPrefs.setState({ enabled: false, known: true });
  resetExtension();
  useExtension.setState({ status: { enabled: false, port: 7434, running: false, problem: null, paired: [], pairing: null } });
  usePrefs.setState({ navPinned: null, foldedSections: [], favourites: [], pinnedPages: [] });
  useShell.setState({ sidebarOpen: true, namingProject: false });
  useWorkspace.setState({ client: null, ready: true, notes: [note("library/plain.md")], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
});
afterEach(cleanup);

describe("no Captures entry in the sidebar", () => {
  it("is not listed with captures in the vault", () => {
    useWorkspace.setState({ notes: [note("library/plain.md"), note("inbox/clip.md", ["capture"])] });
    render(<Sidebar />);
    expect(names()).toEqual(["Home", "Inbox", "Journal", "Tasks", "Calendar", "Slides"]);
  });

  it("is not listed while the extension or the browser is on", () => {
    render(<Sidebar />);
    act(() => useExtension.setState({ status: { enabled: true, port: 7434, running: true, problem: null, paired: [], pairing: null } }));
    act(() => useBrowserPrefs.setState({ enabled: true, known: true }));
    expect(names()).not.toContain("Captures");
  });

  it("is not in All views either, so there is nothing to pin", () => {
    useWorkspace.setState({ notes: [note("inbox/clip.md", ["capture"])] });
    render(<Sidebar />);
    fireEvent.click(screen.getByRole("button", { name: "All views" }));
    expect(screen.getByRole("button", { name: "Pin Tag Database to the sidebar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pin Captures to the sidebar" })).toBeNull();
  });

  it("keeps the Tag Database in sight while the Captures database is open, so it has a place to land", () => {
    render(<Sidebar />);
    act(() => useWorkspace.getState().go(capturesPlace));
    expect(names()).toContain("Tag Database");
  });
});
