// The Settings index: every group and control the single long page had is
// still there, and a search finds settings by label, explanation or keyword.

import { describe, expect, it } from "vitest";

import { cardIds, ENTRIES, entryById, GROUPS, groupById, groupOf, PARTS, rowDomId, searchSettings, sectionId, settingsTarget } from "./index";
import { hasWords, pieces, wordsOf } from "./search";

/** What had a page of its own before there were 16 groups, and the group it is in now. */
const OLD_GROUPS: [name: string, group: string][] = [
  ["Appearance", "appearance"],
  ["Pages", "pages"],
  ["Sidebar", "sidebar"],
  ["Home", "sidebar"],
  ["Slides", "slides"],
  ["Whiteboards", "slides"],
  ["Calendar", "calendar"],
  ["Diagrams", "plugins"],
  ["Browser", "browser"],
  ["Browser extension", "browser"],
  ["Templates", "pages"],
  ["AI providers", "ai"],
  ["Search by meaning", "ai"],
  ["AI agents", "agents"],
  ["Vault", "vault"],
  ["History", "safety"],
  ["Backup", "backup"],
  ["Keyboard shortcuts", "shortcuts"],
  ["Plugins", "plugins"],
  ["About", "about"],
];

/** Every control of the old page: the group it is in now, and its label. */
const OLD_CONTROLS: [group: string, label: string][] = [
  ["Appearance", "Theme"],
  ["Appearance", "Accent colour"],
  ["Appearance", "Interface size"],
  ["Appearance", "Motion"],
  ["Pages", "Font"],
  ["Pages", "Text size"],
  ["Pages", "Page width"],
  ["Pages", "Check spelling"],
  ["Pages", "Pages open in new tabs"],
  ["Pages", "Pages in views"],
  ["Pages", "Links and sub-pages"],
  ["Pages", "Open to the right"],
  ["Sidebar and Home", "Show quick notes under projects"],
  ["Sidebar and Home", "Views and sections"],
  ["Calendar", "Weeks start on"],
  ["Calendar", "Journal"],
  ["Calendar", "Dated notes"],
  ["Calendar", "To-dos"],
  ["Calendar", "Mentions"],
  ["Calendar", "Made that day"],
  ["Calendar", "Subscribed calendars"],
  ["Calendar", "Subscribe to a calendar"],
  ["Plugins", "Diagram editor"],
  ["Plugins", "Licence and credit"],
  ["Browser", "Use the browser"],
  ["Browser", "Search engine"],
  ["Browser", "Add a search engine"],
  ["Browser", "Favourite sites"],
  ["Browser", "Open web links in"],
  ["Browser", "Browsing data"],
  ["Browser", "Sites that refuse sign-in"],
  ["Browser", "Let the browser extension reach KastenFlow"],
  ["Browser", "Port the extension uses"],
  ["Browser", "Pair an extension"],
  ["Browser", "Paired extensions"],
  ["Browser", "Put the extension in Chrome or Edge"],
  ["Pages", "Templates"],
  ["Pages", "Journal days start from"],
  ["Pages", "Starter kits"],
  ["Pages", "New starter templates"],
  ["AI", "Providers"],
  ["AI", "Use your ChatGPT plan"],
  ["AI", "Provider for search"],
  ["AI", "Embedding model"],
  ["AI", "Prepare your notes"],
  ["AI agents", "Connect an app"],
  ["AI agents", "Connect Claude Code"],
  ["AI agents", "Claude Desktop, Cursor and other MCP apps"],
  ["AI agents", "Apps that connect by address"],
  ["AI agents", "Changes waiting and past sessions"],
  ["AI agents", "Largest removal"],
  ["AI agents", "Notes changed in 10 minutes"],
  ["AI agents", "Notes trashed per session"],
  ["AI agents", "Cards removed from a board at once"],
  ["AI agents", "Slides taken out of decks in 10 minutes"],
  ["AI agents", "Largest single write"],
  ["AI agents", "Largest picture an agent may add"],
  ["AI agents", "Pictures added in 10 minutes"],
  ["AI agents", "Picture data added in 10 minutes"],
  ["Vault", "Notes live in"],
  ["Vault", "Import notes"],
  ["Vault", "Switch vault"],
  ["Privacy and safety", "Vault in a synced folder"],
  ["Privacy and safety", "History"],
  ["Backup and sync", "Back up to GitHub"],
  ["Backup and sync", "Back up to another git host"],
  ["Backup and sync", "Get latest"],
  ["Backup and sync", "Backup files"],
  ["Backup and sync", "When to back up"],
  ["Backup and sync", "Changes from other computers"],
  ["Backup and sync", "State of the backup"],
  ["Backup and sync", "What is not in the backup"],
  ["Privacy and safety", "Check the vault"],
  ["Quick note and notifications", "Keep running when the window closes"],
  ["Quick note and notifications", "Quick note from any app"],
  ["Quick note and notifications", "Notifications"],
  ["Keyboard shortcuts", "All shortcuts on one sheet"],
  ["Keyboard shortcuts", "Change a command's keys"],
  ["About", "Version"],
  ["About", "Updates"],
  ["About", "Check for new versions"],
  ["About", "Download new versions automatically"],
  ["About", "Open-source licences"],
];

describe("the index of groups", () => {
  it("has each group once, and still finds every old one by its name and its id", () => {
    expect(new Set(GROUPS.map((g) => g.id)).size).toBe(GROUPS.length);
    expect(new Set(GROUPS.map((g) => g.title)).size).toBe(GROUPS.length);
    for (const [name, group] of OLD_GROUPS) {
      const to = settingsTarget(name);
      expect(to && groupOf(to.group), name).toBe(group);
    }
    for (const id of ["home", "boards", "diagrams", "extension", "templates", "search", "history"]) expect(groupOf(id), id).not.toBeNull();
    expect(groupOf("nothing like it")).toBeNull();
    expect(groupOf(4)).toBeNull();
  });

  it("finds Plugins by name and by a word of its entry", () => {
    expect(settingsTarget("settings/plugins")).toEqual({ group: "plugins" });
    expect(entryById("plugins.list")?.group).toBe("plugins");
    expect([...searchSettings("add-ons", false).ids]).toEqual(["plugins.list"]);
  });

  it("gives every group an icon, a one-line blurb and a name that finds it", () => {
    for (const g of GROUPS) {
      expect(g.icon, g.id).toBeTruthy();
      expect(g.blurb.length, g.id).toBeGreaterThan(0);
      expect(g.blurb.length, g.id).toBeLessThan(72);
      expect(settingsTarget(g.title), g.title).toEqual({ group: g.id });
      expect(settingsTarget(g.id), g.id).toEqual({ group: g.id });
    }
    expect(settingsTarget("  history AND backup ")).toEqual({ group: "safety" });
    expect(settingsTarget("Subscribed calendars")).toEqual({ group: "calendar" });
  });
});

describe("the index of settings", () => {
  it("still has every control of the old page, in its group", () => {
    for (const [group, label] of OLD_CONTROLS) {
      const found = ENTRIES.some((e) => e.label === label && groupById(e.group).title === group);
      expect(found, `${group}: ${label}`).toBe(true);
    }
  });

  it("has unique ids that start with the part they belong to, and a group for each entry", () => {
    const ids = ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of ENTRIES) {
      expect(Object.keys(PARTS), e.id).toContain(e.id.split(".")[0]);
      expect(entryById(e.id)).toBe(e);
      expect(e.label.length, e.id).toBeGreaterThan(0);
    }
    // No two entries of a group share a label.
    for (const g of GROUPS) {
      const labels = ENTRIES.filter((e) => e.group === g.id).map((e) => e.label);
      expect(new Set(labels).size, g.id).toBe(labels.length);
    }
  });

  it("keeps each group's cards: its own, and the sub-cards its page names", () => {
    expect(cardIds("appearance", "Theme and sizes")).toEqual(["appearance.theme", "appearance.accent", "appearance.zoom"]);
    expect(cardIds("appearance", "Animation")).toEqual(["appearance.motion"]);
    expect(cardIds("calendar", "Subscribed calendars")).toEqual(["calendar.feeds", "calendar.subscribe"]);
    expect(cardIds("sidebar", "Sidebar")).toEqual(["sidebar.cards", "sidebar.views"]);
    expect(cardIds("agents", "Review limits")).toHaveLength(9);
  });

  it("names rows and cards in ids the page can use", () => {
    expect(rowDomId("appearance.zoom")).toBe("setting-appearance-zoom");
    expect(sectionId("History")).toBe("settings-history");
    expect(sectionId("AI providers")).toBe("settings-ai-providers");
  });
});

describe("searching Settings", () => {
  const ids = (query: string, desktop = false) => [...searchSettings(query, desktop).ids];

  it("finds a setting by its label", () => {
    expect(ids("interface size")).toContain("appearance.zoom");
    expect(ids("INTERFACE")).toContain("appearance.zoom");
    expect(ids("page width")).toEqual(["pages.pageWidth"]);
  });

  it("finds a setting by a word of its explanation", () => {
    // Only the explanation says "reduce-motion".
    expect(ids("reduce-motion")).toEqual(["appearance.motion"]);
    expect(ids("misspelled")).toEqual([]);
    expect(ids("spell checker")).toEqual(["pages.spellcheck"]);
  });

  it("finds a setting by a keyword it is known by", () => {
    const zoom = searchSettings("zoom", false);
    expect([...zoom.ids]).toEqual(["appearance.zoom"]);
    expect(zoom.byGroup.get("appearance")).toBe(1);
    expect(ids("magnify")).toEqual(["appearance.zoom"]);
    expect(ids("dark")).toContain("appearance.theme");
  });

  it("finds how pages open by the words for it, and in the card the page draws", () => {
    const card = cardIds("pages", "How pages open");
    expect(card).toEqual(["pages.links", "pages.peek", "pages.sidebar", "pages.project", "pages.openButton", "pages.right", "pages.newTabs"]);
    for (const words of ["open", "how pages open"]) expect(ids(words), words).toEqual(expect.arrayContaining(card));
    for (const words of ["peek", "side peek", "side", "full page"]) expect(ids(words), words).toEqual(expect.arrayContaining(["pages.links", "pages.peek", "pages.sidebar"]));
    expect(ids("hover")).toContain("pages.openButton");
  });

  it("needs every word, in any order", () => {
    expect(ids("size interface")).toContain("appearance.zoom");
    expect(ids("interface nonsense")).toEqual([]);
    expect(ids("   ")).toEqual([]);
  });

  it("counts what it found in each group, and in all", () => {
    const found = searchSettings("calendar", false);
    // Every setting of the Calendar group has its group's name to be found by.
    for (const e of ENTRIES.filter((e) => e.group === "calendar" && !e.quiet && e.only !== "desktop")) expect(found.ids.has(e.id), e.id).toBe(true);
    expect(found.byGroup.get("calendar")).toBe(ENTRIES.filter((e) => e.group === "calendar" && e.only !== "desktop").length);
    // Others mention it too, such as where a page picked in the calendar opens.
    expect(found.ids.has("pages.peek")).toBe(true);
    expect([...found.byGroup.values()].reduce((a, b) => a + b, 0)).toBe(found.total);
    expect(found.total).toBe(found.ids.size);
  });

  it("finds the keyboard group, and the keys of the keychain, for 'key'", () => {
    const found = searchSettings("key", false);
    expect(found.byGroup.get("shortcuts")).toBe(3);
    expect(found.byGroup.get("ai")).toBeGreaterThan(0);
    expect(found.ids.has("shortcuts.editor")).toBe(true);
  });

  it("leaves out what the other app does not draw, and what is only there sometimes", () => {
    // Quick capture is in the desktop app only; "Search by meaning works in the desktop app" in the preview only.
    expect(ids("quick capture", false)).not.toContain("desktop.capture");
    expect(ids("quick capture", true)).toContain("desktop.capture");
    expect(ids("works in the desktop app", false)).toContain("search.unavailable");
    expect(ids("works in the desktop app", true)).not.toContain("search.unavailable");
    expect(ids("starter templates", false)).not.toContain("templates.missing");
    expect(ids("vectors", true)).not.toContain("search.vectors");
  });
});

describe("opening Settings by name", () => {
  it("takes a group's title, id or alias", () => {
    expect(settingsTarget("History and backup")).toEqual({ group: "safety" });
    expect(settingsTarget("ai")).toEqual({ group: "ai" });
    expect(settingsTarget("Browser extension")).toEqual({ group: "extension" });
  });

  it("takes a path, with or without kasten: in front, and a row of that group", () => {
    expect(settingsTarget("settings/appearance")).toEqual({ group: "appearance" });
    expect(settingsTarget("kasten:settings/appearance/appearance.zoom")).toEqual({ group: "appearance", row: "appearance.zoom" });
    // A setting that moved is still found by a link that names its old group.
    expect(settingsTarget("settings/pages/pages.keepTabs")).toEqual({ group: "advanced", row: "pages.keepTabs" });
    expect(settingsTarget("kasten:settings/ai")).toEqual({ group: "ai" });
  });

  it("takes an entry id on its own, and says no to what it does not know", () => {
    expect(settingsTarget("browser.webLinks")).toEqual({ group: "browser", row: "browser.webLinks" });
    expect(settingsTarget("settings/nowhere")).toBeNull();
    expect(settingsTarget("")).toBeNull();
    expect(settingsTarget("settings")).toBeNull();
  });
});

describe("the words of a search", () => {
  it("splits a query into lower-case words", () => {
    expect(wordsOf("  Interface   SIZE ")).toEqual(["interface", "size"]);
    expect(wordsOf("")).toEqual([]);
    expect(hasWords(["a", "b"], "Alpha beta")).toBe(true);
    expect(hasWords(["a", "x"], "Alpha beta")).toBe(false);
    expect(hasWords([], "anything")).toBe(false);
  });

  it("cuts a text where the words match, keeping every character", () => {
    const parts = pieces("Interface size and the other size", ["size"]);
    expect(parts.map((p) => p.text).join("")).toBe("Interface size and the other size");
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(["size", "size"]);
    expect(pieces("Keyboard", ["key", "board"]).filter((p) => p.hit).map((p) => p.text)).toEqual(["Key", "board"]);
    expect(pieces("nothing", ["zzz"])).toEqual([{ text: "nothing", hit: false }]);
    expect(pieces("Text (size)", ["(size)"]).filter((p) => p.hit).map((p) => p.text)).toEqual(["(size)"]);
    expect(pieces("anything", [])).toEqual([{ text: "anything", hit: false }]);
  });
});
