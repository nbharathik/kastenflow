// A journal day nobody wrote in: shown as its page will start, made with the
// first input, and never at the cost of what another way put there meanwhile.

import { beforeEach, describe, expect, it } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { DRAFT_HASH, dayDraft, placeKey } from "../workspace/drafts";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { withDrafts } from "../workspace/with-drafts";
import { joinDay, wordsIntoDay } from "./day-draft";

const TEMPLATE = '---\ntitle: "{{date}}"\ntype: journal\n---\n## Plans for {{weekday}}\n\n## Grateful for\n';
let vault: MemoryVault;
let client: VaultClient;
/** Each test has a day of its own: drafts are remembered for the window. */
let n = 1;
let day: string;
const path = () => `journal/2026/${day}.md`;
const body = (text: string) => splitFrontmatter(text).body;
const exists = async () => (await vault.list()).some((note) => note.path === path());

beforeEach(() => {
  vault = new MemoryVault({ "templates/journal.md": TEMPLATE });
  client = withDrafts(vault, { onMade: () => {} });
  day = `2026-03-${String(++n).padStart(2, "0")}`;
});

describe("a journal day not made yet", () => {
  it("shows the text its page starts with, and is not there", async () => {
    const shown = await client.read(dayDraft(day));
    expect(shown.meta).toMatchObject({ kind: "journal", title: day });
    expect(await exists()).toBe(false);
    expect(body(shown.text)).toBe(body((await vault.journal(day)).text));
    expect(body(shown.text)).toContain("## Grateful for");
  });

  it("is made as it was shown with what was typed, and has one place", async () => {
    const draft = dayDraft(day);
    const typed = `${body((await client.read(draft)).text)}\nThe sun.\n`;
    const saved = await client.saveBody(draft, typed, DRAFT_HASH);
    expect(saved.status).toBe("written");
    expect(saved.note.meta.path).toBe(path());
    expect(body(saved.note.text)).toBe(typed);
    expect(placeKey(path())).toBe(draft);
    // Asked for again once its page is gone, it is a new one.
    expect(dayDraft(day)).not.toBe(draft);
  });

  it("keeps what another way put in the day meanwhile", async () => {
    const draft = dayDraft(day);
    const shown = body((await client.read(draft)).text);
    await vault.journal(day);
    await vault.append(path(), "- [ ] Call home");
    const saved = await client.saveBody(draft, shown.replace("## Grateful for", "The sun.\n\n## Grateful for"), DRAFT_HASH);
    expect(saved.status).toBe("merged");
    expect(saved.note.text).toContain("The sun.");
    expect(saved.note.text).toContain("Call home");
    expect(saved.note.text.match(/## Grateful for/g)).toHaveLength(1);
  });

  it("is made by an icon, and typing on the empty day goes on in it", async () => {
    const draft = dayDraft(day);
    const shown = body((await client.read(draft)).text);
    const [icon, typed] = await Promise.all([client.setMeta(draft, "icon", "🌧️"), client.saveBody(draft, `${shown}Rain.\n`, DRAFT_HASH)]);
    expect(icon.meta.icon).toBe("🌧️");
    expect(typed.note.meta.icon).toBe("🌧️");
    expect(typed.note.text).toContain("Rain.");
  });

  it("is a page of its own in a project's journal, started from the project's template", async () => {
    vault = new MemoryVault({ "templates/journal.md": TEMPLATE, "templates/project-journal.md": "## {{project}} on {{weekday}}\n", "projects/trip/_project.md": "---\ntitle: Seaside trip\ntype: project\n---\n" });
    client = withDrafts(vault, { onMade: () => {} });
    const draft = dayDraft(day, "trip");
    expect(draft).not.toBe(dayDraft(day));
    const shown = body((await client.read(draft)).text);
    expect(shown).toMatch(/^## trip on \w+day\n$/);
    expect((await vault.list()).some((note) => note.kind === "journal")).toBe(false);
    const saved = await client.saveBody(draft, `${shown}Packed.\n`, DRAFT_HASH);
    expect(saved.note.meta).toMatchObject({ path: `projects/trip/${path()}`, kind: "journal", project: "trip", title: day });
    expect(saved.note.text).toContain("Packed.");
    // The vault's own day is not touched, and without a template for projects a day starts as every day does.
    expect(await exists()).toBe(false);
    vault = new MemoryVault({ "templates/journal.md": TEMPLATE, "projects/trip/_project.md": "---\ntitle: Seaside trip\ntype: project\n---\n" });
    client = withDrafts(vault, { onMade: () => {} });
    expect(body((await client.read(dayDraft(day, "trip"))).text)).toBe(body((await vault.journal(day, "trip")).text));
    expect(body((await vault.journal(day, "trip")).text)).toContain("## Grateful for");
  });

  it("takes words kept from an earlier run into its page", async () => {
    await wordsIntoDay(client, day, "Kept words.");
    expect((await vault.read(path())).text).toContain("Kept words.");
    await vault.create({ kind: "project", title: "Trip", date: day });
    await wordsIntoDay(client, day, "Kept for the trip.", "trip");
    expect((await vault.read(`projects/trip/${path()}`)).text).toContain("Kept for the trip.");
    // Where both changed the same words, both stay.
    expect(joinDay("", "Mine", "Theirs\n")).toBe("Theirs\n\nMine");
  });
});
