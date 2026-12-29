// Settings as a window of two panes: the groups and a search on the left,
// one group at a time (or what a search found) on the right.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chooseZoom } from "../../../../lib/zoom";
import { resetChat, scriptedChat } from "../../../chat/test-kit";
import { COMMANDS } from "../../overlays/commands";
import { usePrefs } from "../../prefs";
import { commandHits } from "./command-search";
import { openSettingsAt, useSettingsJump } from "./jump";
import { Settings } from "./Settings";

beforeEach(() => {
  localStorage.clear();
  useSettingsJump.setState({ open: false, target: null, typed: "" });
  resetChat(scriptedChat([]));
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  usePrefs.getState().setTheme("system");
  usePrefs.getState().set({ accent: "blue", motion: "system", textSize: "normal", lineSpacing: "normal" });
  await chooseZoom("auto");
  localStorage.clear();
});

const nav = () => screen.getByRole("navigation", { name: "Settings groups" });
const item = (name: string | RegExp) => within(nav()).getByRole("button", { name });
/** What the list shows: its groups, with any counts. */
const listed = () => [...nav().querySelectorAll("[data-nav]")].map((b) => b.textContent);
const search = () => screen.getByRole("textbox", { name: "Search settings" }) as HTMLInputElement;
const title = () => screen.getAllByRole("heading", { level: 2 })[0]!.textContent;
const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
const header = () => document.querySelector<HTMLElement>(".kasten-set-head")!;

describe("the two panes", () => {
  it("lists the groups in the order people meet them, and opens the first", () => {
    render(<Settings onClose={() => {}} />);
    expect(listed()).toEqual([
      "Appearance",
      "Pages",
      "Sidebar and Home",
      "Slides and whiteboards",
      "Calendar",
      "AI",
      "AI agents",
      "Keyboard shortcuts",
      "Quick note and notifications",
      "Backup and sync",
      "Vault",
      "Privacy and safety",
      "Browser",
      "Plugins",
      "Advanced",
      "About",
    ]);
    expect(item("Appearance").getAttribute("aria-current")).toBe("page");
    expect(nav().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(title()).toBe("Appearance");
    expect(screen.getByText("Theme, colour, sizes and what makes reading easier")).toBeTruthy();
  });

  it("shows one group at a time, not a page of everything", () => {
    render(<Settings onClose={() => {}} />);
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Font" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Full width" })).toBeNull();
    fireEvent.click(item("Pages"));
    expect(title()).toBe("Pages");
    expect(screen.getByRole("radiogroup", { name: "Font" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Theme" })).toBeNull();
    expect(item("Pages").getAttribute("aria-current")).toBe("page");
    expect(item("Appearance").getAttribute("aria-current")).toBeNull();
  });

  it("remembers the group it was left on", () => {
    const first = render(<Settings onClose={() => {}} />);
    fireEvent.click(item("Pages"));
    first.unmount();
    render(<Settings onClose={() => {}} />);
    expect(title()).toBe("Pages");
  });

  it("remembers where each group was scrolled to, and goes back there, also when the window is opened again", () => {
    const first = render(<Settings onClose={() => {}} />);
    const main = () => document.querySelector<HTMLElement>(".kasten-set-main")!;
    main().scrollTop = 120;
    fireEvent.scroll(main());
    fireEvent.click(item("Pages"));
    expect(main().scrollTop).toBe(0);
    main().scrollTop = 40;
    fireEvent.scroll(main());
    fireEvent.click(item("Appearance"));
    expect(main().scrollTop).toBe(120);
    fireEvent.click(item("Pages"));
    expect(main().scrollTop).toBe(40);
    expect(JSON.parse(localStorage.getItem("kasten.settings")!).scroll).toEqual({ appearance: 120, pages: 40 });
    first.unmount();
    render(<Settings onClose={() => {}} />);
    expect(title()).toBe("Pages");
    expect(main().scrollTop).toBe(40);
    expect(JSON.parse(localStorage.getItem("kasten.settings")!)).toMatchObject({ group: "pages" });
  });

  it("keeps a position that is not a number or not a group out of what it reads", () => {
    localStorage.setItem("kasten.settings", JSON.stringify({ group: "pages", scroll: { pages: "far", nowhere: 10, appearance: -5, slides: 30 } }));
    render(<Settings onClose={() => {}} />);
    expect(document.querySelector<HTMLElement>(".kasten-set-main")!.scrollTop).toBe(0);
    fireEvent.click(item("Slides and whiteboards"));
    expect(document.querySelector<HTMLElement>(".kasten-set-main")!.scrollTop).toBe(30);
  });

  it("opens where 1.2.5 left it, also at a group that is a part of another now", () => {
    localStorage.setItem("kasten.settings", JSON.stringify({ group: "history", scroll: {}, folded: ["General"] }));
    render(<Settings onClose={() => {}} />);
    expect(title()).toBe("Privacy and safety");
  });

  it("gives each group a header with a one-line blurb and, for some, a ? with more", () => {
    render(<Settings onClose={() => {}} />);
    fireEvent.click(item("AI agents"));
    expect(within(header()).getByText("What agents may do, and connecting one")).toBeTruthy();
    expect(header().textContent).not.toContain("MCP server");
    fireEvent.click(within(header()).getByRole("button", { name: "About AI agents" }));
    expect(within(header()).getByRole("status").textContent).toContain("KastenFlow's MCP server");
  });
});

describe("the keyboard", () => {
  it("moves between the groups with the arrows, Home and End, one stop for Tab", () => {
    render(<Settings onClose={() => {}} />);
    expect(item("Appearance").tabIndex).toBe(0);
    expect(item("Pages").tabIndex).toBe(-1);
    item("Appearance").focus();
    fireEvent.keyDown(item("Appearance"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("Pages"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(item("Appearance"));
    // Up from the first is the search again.
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(search());
    item("Pages").focus();
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(item("About"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("About"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(item("Appearance"));
  });

  it("opens the focused group on Enter, which a button takes as a click", () => {
    render(<Settings onClose={() => {}} />);
    item("Appearance").focus();
    fireEvent.keyDown(item("Appearance"), { key: "ArrowDown" });
    fireEvent.click(document.activeElement!);
    expect(title()).toBe("Pages");
  });

  it("goes to the search with / and with Ctrl+F, but types a / in it", () => {
    render(<Settings onClose={() => {}} />);
    item("Appearance").focus();
    expect(fireEvent.keyDown(item("Appearance"), { key: "/" })).toBe(false);
    expect(document.activeElement).toBe(search());
    expect(fireEvent.keyDown(search(), { key: "/" })).toBe(true);

    item("Pages").focus();
    expect(fireEvent.keyDown(item("Pages"), { key: "f", ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(search());
  });

  it("takes Down from the search to the list", () => {
    render(<Settings onClose={() => {}} />);
    search().focus();
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("Appearance"));
  });
});

describe("searching", () => {
  it("finds a setting by a keyword, and lists only the groups that have one, with how many", () => {
    render(<Settings onClose={() => {}} />);
    type("zoom");
    expect(title()).toBe("Search results");
    // The zoom commands are found too, in the Keyboard shortcuts group.
    const zoomKeys = commandHits(["zoom"]).length;
    expect(zoomKeys).toBeGreaterThan(0);
    expect(screen.getByText(`1 setting and ${zoomKeys} ${zoomKeys === 1 ? "shortcut" : "shortcuts"} in 2 groups`)).toBeTruthy();
    expect(listed()).toEqual(["Appearance1", `Keyboard shortcuts${zoomKeys}`]);
    // The row is drawn as it is on its page, and no other row is.
    expect(screen.getByRole("radiogroup", { name: "Interface size" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Theme" })).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Text size" })).toBeNull();
    // Its group is the breadcrumb, and the word found is marked.
    expect(screen.getByRole("heading", { level: 3, name: "Appearance" })).toBeTruthy();
    expect(screen.getByText("zoom", { selector: "mark" })).toBeTruthy();
  });

  it("marks the words found in a setting's name and in its explanation", () => {
    render(<Settings onClose={() => {}} />);
    type("interface size");
    const row = document.getElementById("setting-appearance-zoom")!;
    expect([...row.querySelectorAll("mark")].map((m) => m.textContent?.toLowerCase())).toEqual(expect.arrayContaining(["interface", "size"]));
    expect(row.querySelector(".kasten-set-name")!.textContent).toBe("Interface size");
  });

  it("searches every group at once for a word they share", () => {
    render(<Settings onClose={() => {}} />);
    type("calendar");
    const groups = listed();
    expect(groups).toContain("Calendar9");
    expect(groups.some((g) => g?.startsWith("Pages"))).toBe(true);
    expect(within(nav()).queryByRole("button", { name: /^Sidebar/ })).toBeNull();
    // The Calendar group is drawn with its own settings.
    expect(screen.getByRole("heading", { level: 3, name: "Calendar" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Weeks start on" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Journal" })).toBeTruthy();
    // And the word is marked wherever it is said.
    expect(screen.getAllByText("calendar", { selector: "mark" }).length).toBeGreaterThan(0);
  });

  it("shows a setting too big to draw as a line that opens its group at it", () => {
    render(<Settings onClose={() => {}} />);
    type("key");
    expect(listed()).toEqual(expect.arrayContaining([expect.stringMatching(/^Keyboard shortcuts\d$/), expect.stringMatching(/^AI\d$/)]));
    fireEvent.click(screen.getByRole("button", { name: "Open Change a command's keys in Keyboard shortcuts" }));
    expect(search().value).toBe("");
    expect(title()).toBe("Keyboard shortcuts");
    expect(document.getElementById("setting-shortcuts-editor")!.classList.contains("is-flash")).toBe(true);
    expect(screen.getByRole("searchbox", { name: "Find a command or key" })).toBeTruthy();
  });

  it("finds a shortcut command by its name, and a click goes to its row in the key editor", () => {
    render(<Settings onClose={() => {}} />);
    type("unfold all");
    expect(title()).toBe("Search results");
    expect(header().querySelector(".kasten-set-blurb")!.textContent).toBe("1 shortcut in 1 group");
    expect(listed()).toEqual(["Keyboard shortcuts1"]);
    // The found command is a line with its key; the key editor itself is not drawn in the results.
    const line = screen.getByRole("button", { name: "Open the key for Unfold all sections in Keyboard shortcuts" });
    expect(screen.queryByRole("searchbox", { name: "Find a command or key" })).toBeNull();
    fireEvent.click(line);
    expect(search().value).toBe("");
    expect(title()).toBe("Keyboard shortcuts");
    const row = document.getElementById("setting-shortcuts-key-unfold-sections")!;
    expect(row.classList.contains("is-flash")).toBe(true);
    expect(row.textContent).toContain("Unfold all sections");
    expect(within(row).getByRole("button", { name: "Change the key for Unfold all sections" })).toBeTruthy();
  });

  it("says nothing of shortcuts when no command's name has the words", () => {
    render(<Settings onClose={() => {}} />);
    type("interface size");
    expect(screen.getByText("1 setting in 1 group")).toBeTruthy();
    expect(listed()).toEqual(["Appearance1"]);
  });

  it("says when nothing matches, and Clear brings the group back", () => {
    render(<Settings onClose={() => {}} />);
    type("zzzz");
    expect(screen.getByText("No settings match “zzzz”")).toBeTruthy();
    expect(screen.getByText("Nothing found")).toBeTruthy();
    expect(listed()).toEqual([]);
    fireEvent.click(within(document.querySelector<HTMLElement>(".kasten-set-empty")!).getByRole("button", { name: "Clear search" }));
    expect(search().value).toBe("");
    expect(title()).toBe("Appearance");
  });

  it("is emptied by Escape, in the box and outside it", () => {
    render(<Settings onClose={() => {}} />);
    type("zoom");
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(search().value).toBe("");
    expect(title()).toBe("Appearance");

    type("zoom");
    const row = document.getElementById("setting-appearance-zoom")!;
    fireEvent.keyDown(row.querySelector("button")!, { key: "Escape" });
    expect(search().value).toBe("");
  });

  it("takes a group in the list as a place to scroll to in the results, and scrolls nothing but the column", () => {
    render(<Settings onClose={() => {}} />);
    type("calendar");
    const results = document.getElementById("settings-results-pages")!;
    const whole = vi.spyOn(results, "scrollIntoView");
    const column = document.querySelector<HTMLElement>(".kasten-set-main")!;
    vi.spyOn(results, "getBoundingClientRect").mockReturnValue({ top: 300 } as DOMRect);
    fireEvent.click(item(/^Pages/));
    expect(column.scrollTop).toBe(300);
    expect(whole).not.toHaveBeenCalled();
    expect(title()).toBe("Search results");
  });

  it("goes from a found setting to its row with Enter or its name", () => {
    render(<Settings onClose={() => {}} />);
    type("interface size");
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(title()).toBe("Appearance");
    expect(document.getElementById("setting-appearance-zoom")!.classList.contains("is-flash")).toBe(true);
  });

  it("leaves search results as they were when the search is cleared", () => {
    render(<Settings onClose={() => {}} />);
    fireEvent.click(item("Pages"));
    type("zoom");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(title()).toBe("Pages");
  });
});

describe("opening Settings at a place", () => {
  it("goes to a group, and marks a row of it for a moment", async () => {
    render(<Settings onClose={() => {}} />);
    act(() => openSettingsAt({ group: "browser", row: "browser.webLinks" }));
    await waitFor(() => expect(title()).toBe("Browser"));
    expect(document.getElementById("setting-browser-webLinks")!.classList.contains("is-flash")).toBe(true);
    expect(useSettingsJump.getState().target).toBeNull();
  });

  it("takes a group's old name, and one that was asked for before it was drawn", () => {
    openSettingsAt("History and backup");
    render(<Settings onClose={() => {}} />);
    expect(title()).toBe("Privacy and safety");
    expect(item("Privacy and safety").getAttribute("aria-current")).toBe("page");
    act(() => openSettingsAt("settings/ai/ai.providers"));
    expect(title()).toBe("AI");
  });

  it("goes to the top for a group and to its card for a part, which is marked, not to where the group was left", async () => {
    localStorage.setItem("kasten.settings", JSON.stringify({ group: "pages", scroll: { ai: 300, slides: 200 } }));
    render(<Settings onClose={() => {}} />);
    act(() => openSettingsAt("chatgpt"));
    expect(title()).toBe("AI");
    expect(document.querySelector<HTMLElement>(".kasten-set-main")!.scrollTop).toBe(0);
    act(() => openSettingsAt("Whiteboards"));
    expect(title()).toBe("Slides and whiteboards");
    const card = document.getElementById("settings-whiteboards")!;
    expect(card.classList.contains("is-flash")).toBe(true);
    await waitFor(() => expect(card.contains(document.activeElement)).toBe(true));
  });

  it("finds a plugin's settings while the plugin is off, and says how to turn it on", () => {
    render(<Settings onClose={() => {}} />);
    type("wait after typing");
    expect(listed()).toEqual(["Plugins1"]);
    expect(screen.getByRole("button", { name: "Turn on LaTeX" })).toBeTruthy();
    // Without a search the plugin's own card is enough.
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    fireEvent.click(item("Plugins"));
    expect(screen.queryByRole("button", { name: "Turn on LaTeX" })).toBeNull();
  });

  it("ends a search it was asked to leave, or starts the one it was asked for", () => {
    render(<Settings onClose={() => {}} />);
    type("zoom");
    act(() => openSettingsAt({ group: "pages" }));
    expect(search().value).toBe("");
    expect(title()).toBe("Pages");
    act(() => openSettingsAt({ search: "calendar" }));
    expect(search().value).toBe("calendar");
    expect(title()).toBe("Search results");
  });

  it("puts the cursor in the search when the palette's Settings is run", async () => {
    render(<Settings onClose={() => {}} />);
    fireEvent.click(item("Pages"));
    act(() => COMMANDS.find((c) => c.id === "settings")!.run());
    await waitFor(() => expect(document.activeElement).toBe(search()));
    // The group it was on stays.
    expect(title()).toBe("Pages");
  });
});

describe("a narrow window", () => {
  it("shows the list first, then the group, with a way back to the list", async () => {
    const wide = window.innerWidth;
    Object.assign(window, { innerWidth: 640 });
    render(<Settings onClose={() => {}} />);
    const main = document.querySelector<HTMLElement>(".kasten-set-main")!;
    expect(main.hidden).toBe(true);
    item("Calendar").focus();
    fireEvent.click(item("Calendar"));
    expect(main.hidden).toBe(false);
    expect(title()).toBe("Calendar");
    expect(listed()).toEqual([]);
    // The keyboard goes with it: to the way back, and then to the group in the list.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "All settings" })));
    fireEvent.click(screen.getByRole("button", { name: "All settings" }));
    expect(main.hidden).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(item("Calendar")));
    // A search shows what it found.
    type("zoom");
    expect(main.hidden).toBe(false);
    expect(title()).toBe("Search results");
    Object.assign(window, { innerWidth: wide });
  });
});

describe("back to the usual", () => {
  it("is offered for a group while something in it differs, says what goes back, and does it", async () => {
    render(<Settings onClose={() => {}} />);
    const reset = () => screen.queryByRole("button", { name: "Reset this group" });
    expect(reset()).toBeNull();
    act(() => {
      usePrefs.getState().setTheme("dark");
      usePrefs.getState().set({ accent: "pink", motion: "off", lineSpacing: "most" });
    });
    await act(async () => void (await chooseZoom(1.25)));
    fireEvent.click(await screen.findByRole("button", { name: "Reset this group" }));
    const asked = screen.getByRole("dialog");
    expect(within(asked).getAllByRole("listitem").map((li) => li.textContent)).toEqual(expect.arrayContaining(["Theme", "Accent colour", "Motion", "Space between lines", "Interface size"]));
    await act(async () => fireEvent.click(within(asked).getByRole("button", { name: "Reset" })));
    await waitFor(() => expect(reset()).toBeNull());
    expect(document.activeElement?.textContent).toBe("Appearance");
    expect(usePrefs.getState()).toMatchObject({ theme: "system", accent: "blue", motion: "system", lineSpacing: "normal" });
  });
});
