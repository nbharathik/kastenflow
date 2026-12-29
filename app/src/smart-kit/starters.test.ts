import { beforeEach, describe, expect, it } from "vitest";

import { fakeHost, flush, kitFiles, loadKit, type FakeHost, type Kit } from "./test-support/env";

const RAW = import.meta.glob<string>("./starters/*/*", { query: "?raw", import: "default", eager: true });
const file = (slug: string, name: string): string => RAW[`./starters/${slug}/${name}`] ?? "";
const TAGS: Record<string, string> = {
  dashboard: "tracked", tracker: "deadline", gallery: "picture", map: "place", timeline: "event",
  habits: "habit", countdown: "countdown", reading: "book", board: "task", calendar: "event", progress: "goal", focus: "focus", week: "event",
};
const SLUGS = Object.keys(TAGS);
/** The ones that have something to show without a single note. */
const ALWAYS = ["calendar", "focus", "week"];
const WITH_EMPTY = SLUGS.filter((s) => !ALWAYS.includes(s));

const isoIn = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Sample notes (as the app sends them) for each starter. */
const NOTES: Record<string, unknown[]> = {
  dashboard: [
    { id: "a", title: "Write intro", props: { status: "done" } },
    { id: "b", title: "Run study", props: { status: "doing", due: isoIn(3) } },
    { id: "c", title: "Submit", props: { due: isoIn(60) } },
  ],
  tracker: [
    { id: "a", title: "Abstract", props: { date: isoIn(10), event: "CHI", aoe: true, status: "To do" } },
    { id: "b", title: "Camera-ready", props: { date: isoIn(50), event: "CHI", announced: false } },
    { id: "c", title: "Workshop", props: { date: isoIn(30), end: isoIn(32), event: "ICML" } },
    { id: "d", title: "No date yet", props: {} },
  ],
  gallery: [
    { id: "a", title: "Sketch", props: { image: "assets/sketch.png", caption: "First pass" } },
    { id: "b", title: "Blank", props: {} },
  ],
  map: [
    { id: "a", title: "Lisbon", props: { lat: 38.7, lon: -9.1, country: "Europe", when: "2027" } },
    { id: "b", title: "Tokyo", props: { lat: "35.7", lon: "139.7", country: "Asia" } },
    { id: "c", title: "Nowhere", props: {} },
  ],
  timeline: [
    { id: "a", title: "Kickoff", props: { date: isoIn(-5), lane: "Plan" } },
    { id: "b", title: "Build", props: { date: isoIn(2), end: isoIn(20), lane: "Make" } },
    { id: "c", title: "Launch", props: { date: isoIn(40), announced: false, lane: "Make" } },
  ],
  habits: [
    { id: "a", title: "Read", props: { days: [isoIn(-2), isoIn(-1)] } },
    { id: "b", title: "Walk", props: {} },
  ],
  countdown: [
    { id: "a", title: "Holiday", props: { date: isoIn(12) } },
    { id: "b", title: "Party", props: { date: isoIn(3) } },
    { id: "c", title: "Over", props: { date: isoIn(-3) } },
  ],
  reading: [
    { id: "a", title: "Dune", props: { status: "Reading", page: 100, pages: 400 } },
    { id: "b", title: "Emma", props: {} },
  ],
  board: [
    { id: "a", title: "Plan", props: { status: "doing" } },
    { id: "b", title: "Ship", props: { status: "Blocked" } },
  ],
  progress: [{ id: "a", title: "Books", props: { now: 3, goal: 12 } }],
};

let kit: Kit;
let host: FakeHost;
const q = (sel: string) => document.querySelectorAll(sel);
const texts = (sel: string) => Array.from(q(sel)).map((e) => e.textContent);
const scriptsOf = (html: string) => Array.from(new DOMParser().parseFromString(html, "text/html").querySelectorAll("script[src]")).map((s) => s.getAttribute("src")!);
const kitFilesOf = (slug: string) => scriptsOf(file(slug, "index.html")).filter((s) => s.startsWith("smart://kit/1/")).map((s) => s.replace("smart://kit/1/", ""));

/** Open a starter the way the app would: its markup, the kit scripts it lists, a bridge, then its own script. */
async function open(slug: string, notes: unknown[] | "fail", settings: Record<string, unknown> = {}) {
  document.body.innerHTML = new DOMParser().parseFromString(file(slug, "index.html"), "text/html").body.innerHTML;
  kit = loadKit(kitFilesOf(slug));
  host = fakeHost({
    watch: () => {
      if (notes === "fail") throw { code: "refused", message: "not allowed" };
      return notes;
    },
  });
  host.on("update", { status: "done" });
  host.on("createNote", { status: "done" });
  host.on("tasks", []);
  kit.start({ transport: host.transport, captureErrors: false });
  host.emit({ event: "init", pageId: "p", theme: "light", settings });
  (0, eval)(file(slug, "app.js"));
  await flush();
}
const pushNotes = async (value: unknown[]) => {
  host.emit({ event: "watch", watchId: host.ofKind("watch")[0].args.watchId, value });
  await flush();
};

beforeEach(() => {
  document.body.innerHTML = "";
});

describe.each(SLUGS)("starter %s: files", (slug) => {
  it("has a manifest, a page, a script and a Markdown body", () => {
    for (const name of ["smart.yaml", "index.html", "app.js", "page.md", "preview.svg"]) expect(file(slug, name).length, name).toBeGreaterThan(0);
    const yaml = file(slug, "smart.yaml");
    expect(yaml).toMatch(/^version: 1$/m);
    expect(yaml).toMatch(/^title: \S/m);
    expect(yaml).toMatch(/^kit: "1"$/m);
    expect(yaml).toContain(`tag: ${TAGS[slug]}`);
    expect(Number(/^ {2}height: (\d+)$/m.exec(yaml)?.[1])).toBeLessThanOrEqual(1200);
    expect(file(slug, "page.md")).toMatch(/^# \S/);
    expect(file(slug, "page.md")).toContain(`#${TAGS[slug]}`);
  });

  it("has a title, a tag and a colour a person can change, and a small picture for the gallery", () => {
    const yaml = file(slug, "smart.yaml");
    for (const type of ["text", "tag", "color"]) expect(yaml).toMatch(new RegExp(`type: ${type}\\b`));
    expect(yaml).toMatch(new RegExp(`type: tag, default: ${TAGS[slug]} `));
    expect(file(slug, "index.html")).toContain('data-setting="title"');
    expect(file(slug, "preview.svg").length).toBeLessThanOrEqual(4096);
    expect(file(slug, "preview.svg")).not.toMatch(/<(?:text|script|image|foreignObject)|#[0-9a-f]{3}|https?:(?!\/\/www\.w3\.org)/i);
  });

  it("loads only kit files that exist, in an order that works, plus its own script", () => {
    const html = file(slug, "index.html");
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toContain('name="viewport"');
    expect(html).toContain('href="smart://kit/1/kit.css"');
    expect(html).toContain('href="smart://kit/1/kit-visual.css"');
    const scripts = scriptsOf(html);
    expect(scripts[scripts.length - 1]).toBe("app.js");
    const files = kitFilesOf(slug);
    expect(files[0]).toBe("kit.js");
    for (const f of files) expect(kitFiles().includes(f) || f === "data/world-110m.js", f).toBe(true);
    expect(() => loadKit(files)).not.toThrow();
  });

  it("hard-codes no data, no colours, no network and no internal names", () => {
    const all = ["smart.yaml", "index.html", "app.js", "page.md"].map((n) => file(slug, n)).join("\n");
    const code = file(slug, "app.js");
    expect(code.split("\n").length).toBeLessThan(250);
    expect(code).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|https?:\/\//);
    expect(all).not.toMatch(/#[0-9a-fA-F]{6}\b|\brgba?\(|\bhsla?\(/);
    expect(all).not.toMatch(/\bdev\/|\bADR\b|milestone/i);
    expect(code).not.toMatch(/(?:date|due|start|end|lat|lon)\s*:\s*["']?-?\d/); // no values written into the script
  });
});

describe.each(SLUGS)("starter %s: live notes", (slug) => {
  it("shows nothing but a quiet shell before the first answer", () => {
    document.body.innerHTML = new DOMParser().parseFromString(file(slug, "index.html"), "text/html").body.innerHTML;
    expect(Array.from(q("[id]")).filter((e) => (e as HTMLElement).hidden).length).toBeGreaterThan(0);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it.runIf(WITH_EMPTY.includes(slug))("says in one line how to add data when there is none", async () => {
    await open(slug, []);
    const empty = document.getElementById("empty")!;
    expect(empty.hidden).toBe(false);
    expect(empty.getAttribute("role")).toBe("status");
    expect(empty.textContent).toContain(`#${TAGS[slug]}`);
    expect(empty.textContent!.split("\n")).toHaveLength(1);
  });

  it("follows the tag a person picked, and starts over when it changes", async () => {
    await open(slug, []);
    expect(host.ofKind("watch")[0].args.query).toEqual({ tag: TAGS[slug] });
    host.emit({ event: "settings", settings: { tag: "other", title: "Mine" } });
    await flush();
    expect(host.ofKind("watch").map((m) => m.args.query.tag)).toEqual([TAGS[slug], "other"]);
    expect(document.querySelector("h1")!.textContent).toBe("Mine");
  });

  it("says plainly when the notes cannot be read", async () => {
    await open(slug, "fail");
    const empty = document.getElementById("empty")!;
    expect(empty.hidden).toBe(false);
    expect(empty.getAttribute("role")).toBe("alert");
    expect(empty.textContent).toContain("Could not read your notes");
  });

  it.runIf(WITH_EMPTY.includes(slug))("hides the empty line once there are notes, and goes back to it when they are gone", async () => {
    await open(slug, NOTES[slug]!);
    expect(document.getElementById("empty")!.hidden).toBe(true);
    await pushNotes([]);
    expect(document.getElementById("empty")!.hidden).toBe(false);
  });
});

describe("starter dashboard: content", () => {
  it("counts notes, shows a chart by status and a sortable table, and follows changes", async () => {
    await open("dashboard", NOTES.dashboard!);
    expect(texts(".kit-stat-value")).toEqual(["3", "1", "1"]);
    expect(texts(".kit-stat-label")).toEqual(["Notes", "Done", "Due this week"]);
    expect(document.querySelector('svg[role="img"]')!.getAttribute("aria-label")).toBe("Notes by status");
    expect(texts("tbody tr")).toHaveLength(3);
    expect(texts("th")).toEqual(["Note", "Status", "Due"]);
    await pushNotes([...(NOTES.dashboard as unknown[]), { id: "d", title: "More", props: { status: "done" } }]);
    expect(texts(".kit-stat-value")[0]).toBe("4");
    expect(texts("tbody tr")).toHaveLength(4);
  });

  it("opens the note of a clicked row", async () => {
    await open("dashboard", NOTES.dashboard!);
    (document.querySelector("tbody button") as HTMLElement).click();
    expect(host.ofKind("open").length).toBe(1);
  });
});

describe("starter tracker: content", () => {
  it("draws lanes, counts down to what is coming and groups cards by status", async () => {
    await open("tracker", NOTES.tracker!);
    expect(texts(".kit-tl-lane > .kit-tl-name")).toEqual(["CHI", "ICML"]);
    expect(q(".kit-tl-item")).toHaveLength(3);
    expect(q('.kit-tl-item[data-kind="range"]')).toHaveLength(1);
    expect(texts(".kit-countdown-card h3")).toEqual(["Abstract", "Camera-ready"]);
    expect(q(".kit-countdown-card .kit-badge[data-kind='est']")).toHaveLength(1);
    expect(texts(".kit-countdown-card .kit-badge")).toContain("AoE");
    expect((document.getElementById("status-section") as HTMLElement).hidden).toBe(false);
    expect(Array.from(q("section.kit-kb-col")).map((s) => s.getAttribute("aria-label"))).toEqual(["To do, 1 card"]);
  });

  it("hides the status cards when no note has a status, and follows changes", async () => {
    await open("tracker", [NOTES.tracker![1]]);
    expect((document.getElementById("status-section") as HTMLElement).hidden).toBe(true);
    await pushNotes(NOTES.tracker!);
    expect(q(".kit-tl-item")).toHaveLength(3);
    expect((document.getElementById("status-section") as HTMLElement).hidden).toBe(false);
  });

  it("says how to add data when notes have no date", async () => {
    await open("tracker", [NOTES.tracker![3]]);
    expect(document.getElementById("empty")!.hidden).toBe(false);
  });
});

describe("starter gallery: content", () => {
  it("shows a picture with its caption, a blank frame without an image, and follows changes", async () => {
    await open("gallery", NOTES.gallery!);
    expect(q("img")).toHaveLength(1);
    expect(q("img")[0]!.getAttribute("src")).toBe("assets/sketch.png");
    expect(q("img")[0]!.getAttribute("alt")).toBe("Sketch");
    expect(q(".kit-gallery-blank")).toHaveLength(1);
    expect(texts("figcaption")).toEqual(["SketchFirst pass", "Blank"]);
    expect(Array.from(q("button")).map((b) => b.getAttribute("aria-label"))).toEqual(["Sketch", "Blank"]);
    await pushNotes([NOTES.gallery![0]]);
    expect(q("figure")).toHaveLength(1);
  });
});

describe("starter map: content", () => {
  it("pins notes with a position, highlights their countries and lists the places", async () => {
    await open("map", NOTES.map!);
    expect(q(".kit-pin")).toHaveLength(2);
    expect(texts(".kit-pin-label")).toEqual(["Lisbon", "Tokyo"]);
    expect(q('path[data-on="true"]')).toHaveLength(2);
    expect(texts(".kit-map-item")).toEqual(["Lisbon2027", "Tokyo"]);
    expect(document.querySelector("svg")!.getAttribute("aria-label")).toBe("Places");
    await pushNotes([NOTES.map![0]]);
    expect(q(".kit-pin")).toHaveLength(1);
    expect(q('path[data-on="true"]')).toHaveLength(1);
  });

  it("asks for lat and lon when no note has a position", async () => {
    await open("map", [NOTES.map![2]]);
    expect(document.getElementById("empty")!.textContent).toContain("lat and lon");
  });
});

describe("starter timeline: content", () => {
  it("draws lanes with a today line, an estimate and a range, and follows changes", async () => {
    await open("timeline", NOTES.timeline!);
    expect(texts(".kit-tl-lane > .kit-tl-name")).toEqual(["Plan", "Make"]);
    expect(q('.kit-tl-item[data-kind="range"]')).toHaveLength(1);
    expect(q('.kit-tl-item[data-state="est"]')).toHaveLength(1);
    expect(q(".kit-tl-today")).toHaveLength(1);
    await pushNotes([NOTES.timeline![0]]);
    expect(q(".kit-tl-item")).toHaveLength(1);
  });
});

describe("starters that change notes", () => {
  it("habits: a tick is kept in the note's days, at once on the page, and a second one is not lost", async () => {
    await open("habits", NOTES.habits!, { days: 7 });
    const row = q("tbody tr")[0]!;
    expect(row.querySelector(".streak")!.textContent).toBe("2 days");
    const boxes = Array.from(row.querySelectorAll<HTMLElement>(".day"));
    boxes[6]!.click();
    boxes[0]!.click();
    expect(row.querySelector(".streak")!.textContent).toBe("3 days");
    await flush();
    await flush();
    expect(host.ofKind("update").map((m) => m.args)).toEqual([
      { id: "a", props: { days: [isoIn(-2), isoIn(-1), isoIn(0)] } },
      { id: "a", props: { days: [isoIn(-6), isoIn(-2), isoIn(-1), isoIn(0)] } },
    ]);
  });

  it("habits: a tick kept for review is taken back and says so", async () => {
    await open("habits", NOTES.habits!);
    host.on("update", { status: "pending_review" });
    const last = () => q("tbody tr")[1]!.querySelectorAll<HTMLElement>(".day")[13]!;
    last().click();
    expect(last().getAttribute("aria-pressed")).toBe("true");
    await flush();
    await flush();
    expect(last().getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".kit-say")!.textContent).toContain("review");
  });

  it("the empty state makes the first note, with its tag", async () => {
    await open("reading", [], { tag: "novel" });
    (document.querySelector(".kit-add button") as HTMLElement).click();
    expect(host.ofKind("createNote")[0].args).toEqual({ title: "The next good book", props: { status: "To read" }, tags: ["novel"] });
  });

  it("board: columns come from the settings, and moving a card sets its status", async () => {
    await open("board", NOTES.board!, { columns: "To do, Doing" });
    expect(Array.from(q("section.kit-kb-col")).map((s) => s.getAttribute("aria-label"))).toEqual(["To do, 0 cards", "Doing, 1 card", "Other, 1 card"]);
    const menu = document.querySelector<HTMLSelectElement>(".kit-kb-card select")!;
    menu.value = "To do";
    menu.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(host.ofKind("update")[0].args).toEqual({ id: "a", props: { status: "To do" } });
  });

  it("countdown: shows the next day large, and a day from the settings with no note", async () => {
    await open("countdown", NOTES.countdown!);
    expect(document.querySelector(".next .name")!.textContent).toBe("Party");
    expect(texts(".rest li span:first-child")).toEqual(["Holiday"]);
    await open("countdown", [], { date: isoIn(1) });
    expect(document.querySelector(".count")!.textContent).toBe("1day");
  });

  it("week: a to-do is ticked by its place among its note's to-dos", async () => {
    await open("week", []);
    host.on("tasks", [
      { id: "n", path: "a.md", line: 9, done: false, text: "Second", due: isoIn(0) },
      { id: "n", path: "a.md", line: 4, done: true, text: "First" },
    ]);
    window.dispatchEvent(new Event("focus"));
    await flush();
    const box = document.querySelector<HTMLInputElement>(".things input")!;
    expect(box.getAttribute("aria-label")).toBe("Second");
    box.click();
    expect(host.ofKind("toggleTodo")[0].args).toEqual({ id: "a.md", index: 1 });
  });
});
