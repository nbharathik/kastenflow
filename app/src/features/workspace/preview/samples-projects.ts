// Projects with some weeks of life in them, for the browser preview: what is
// due soon, late, far off or never, what stands still, what is paused and what
// is done. Their days are counted from today, so that they are always so.
// Plain text for the vault, and when each file was last changed.

import { dayFrom } from "../../../lib/dates";

export interface Samples {
  files: Record<string, string>;
  /** Milliseconds since the Unix epoch, by path. */
  times: Record<string, number>;
  /** What agents did in them lately: the page, the session, and how many minutes ago. */
  lately: readonly Lately[];
}

type Lately = readonly [path: string, by: { session: string; client: string }, minutes: number];

interface Page {
  title: string;
  /** Days since it was changed; 0.1 is some two hours. */
  ago: number;
  body: string;
}

interface Project {
  folder: string;
  title: string;
  icon: string;
  summary: string;
  status: "Active" | "Paused" | "Done";
  health?: "On track" | "At risk" | "Blocked";
  /** Days from today. */
  start: number;
  due?: number;
  /** A pause that ends by itself: the day, counted from today, and why. */
  paused?: { until: number; why: string };
  ago: number;
  body: string;
  pages: Page[];
  board?: { file: string; ago: number; cards: string[] };
}

/** `{3}` in a text is the day three days from today, `{-3}` the day three days ago. */
const PROJECTS: readonly Project[] = [
  {
    folder: "river-report",
    title: "River report",
    icon: "🌊",
    summary: "What twelve weeks of water samples say about the river",
    status: "Active",
    health: "At risk",
    start: -61,
    due: 5,
    ago: 1.2,
    body: "The report for the town council, with the samples of the whole summer.\n\n## Updates\n\n- {-2} At risk: Two of the maps are still missing\n- {-9} On track: All samples are counted\n- {-23} On track: Half of the samples are in\n",
    pages: [
      { title: "Report draft", ago: 0.1, body: "The water is cleanest where the reeds stand. Below the bridge the nitrate doubles after every heavy rain, and stays high for three days.\n\n- [x] Write the introduction\n- [x] Put the numbers in one table\n- [ ] Finish the part on the bridge @{1}\n- [ ] Draw the two maps @{2}\n- [ ] Ask Mara to read it @{3}\n" },
      { title: "Samples", ago: 4.3, body: "| Place | Week 1 | Week 6 | Week 12 |\n|---|---|---|---|\n| Mill | 4.1 | 4.4 | 4.0 |\n| Bridge | 6.8 | 9.2 | 8.7 |\n| Reeds | 2.2 | 2.0 | 1.9 |\n\n- [x] Count the last six bottles\n" },
      { title: "Talk with the council", ago: 9.1, body: "They ask for two pages, not twenty: what is wrong, where, and what it would cost.\n" },
    ],
    board: { file: "how-the-parts-fit", ago: 2.4, cards: ["What we asked", "What we measured", "What it means"] },
  },
  {
    folder: "autumn-talk",
    title: "Talk on field notes",
    icon: "🎤",
    summary: "Twenty minutes on keeping notes outdoors",
    status: "Active",
    health: "On track",
    start: -26,
    due: 9,
    ago: 2.1,
    body: "For the naturalists' evening. Twenty minutes, then questions.\n\n## Updates\n\n- {-3} On track: The story stands, the slides come next\n",
    pages: [
      { title: "What to say", ago: 0.8, body: "One thing to remember: a note is for the person you will be in a year.\n\n- [x] Find the three stories\n- [ ] Choose eight pictures @{2}\n- [ ] Say it aloud once, with a clock @{5} 18:30\n- [ ] Ask about the projector\n" },
      { title: "Questions to expect", ago: 3.2, body: "Paper or phone? What about rain? How long does it take each day?\n" },
    ],
  },
  {
    folder: "garden-wall",
    title: "Garden wall",
    icon: "🧱",
    summary: "Mend the dry stone wall before the frost",
    status: "Active",
    start: -48,
    due: -3,
    ago: 6.2,
    body: "Eleven metres, two of them fallen.\n",
    pages: [
      { title: "Order of work", ago: 5.4, body: "- [x] Sort the stones by size\n- [x] Dig out the footing\n- [ ] Lay the first course @{-4}\n- [ ] Order two more bags of gravel @{-1}\n- [ ] Cap the wall\n" },
      { title: "How a dry wall holds", ago: 31, body: "One over two, two over one. The long side goes into the wall, never along it.\n" },
    ],
  },
  {
    folder: "kitchen",
    title: "Kitchen renovation",
    icon: "🍳",
    summary: "A kitchen for four, with a table in it",
    status: "Active",
    health: "On track",
    start: -34,
    due: 74,
    ago: 8.3,
    body: "## Updates\n\n- {-8} On track: The plan is agreed and the first quote is in\n",
    pages: [
      { title: "Quotes", ago: 0.13, body: "| Who | For | Price |\n|---|---|---|\n| Hollis | Cupboards | 4,800 |\n| Bright & Daughter | Wiring | 1,250 |\n\n- [ ] Get a second quote for the wiring @{12}\n- [ ] Choose the tiles\n" },
      { title: "What we want", ago: 20, body: "Light from two sides. A drawer for every pan. Room for a table.\n\n- [x] Measure the room\n- [x] Agree on the plan\n" },
    ],
    board: { file: "floor-plan", ago: 12, cards: ["Window and sink", "Table for four", "Stove and larder"] },
  },
  {
    folder: "bird-count",
    title: "Winter bird count",
    icon: "🐦",
    summary: "Every Sunday at the pond, the same hour",
    status: "Active",
    start: -40,
    ago: 13,
    body: "One hour each Sunday, from the same bench.\n",
    pages: [{ title: "Counts", ago: 4.1, body: "Last Sunday: 14 mallards, 3 coots, one kingfisher.\n\n- [x] Print the sheets\n- [x] Mend the spotting scope\n" }],
  },
  {
    folder: "cello",
    title: "Learn the cello",
    icon: "🎻",
    summary: "One suite by next summer",
    status: "Active",
    start: -120,
    ago: 24,
    body: "A quarter of an hour each day beats two hours on Sunday.\n",
    pages: [{ title: "Practice", ago: 23, body: "- [x] First position, all strings\n- [ ] The slow part of the prelude, without stopping\n- [ ] Find a new teacher\n" }],
  },
  {
    folder: "reading-room",
    title: "Reading room",
    icon: "📚",
    summary: "A shelf of shared books in the old station",
    status: "Paused",
    paused: { until: 41, why: "waiting for the lease" },
    start: -90,
    ago: 19,
    body: "## Updates\n\n- {-19} Stuck: The town has not signed the lease\n",
    pages: [{ title: "Who helps", ago: 40, body: "Ines paints, Tomas builds the shelves, and the school lends the lamps.\n\n- [ ] Ask again about the lease\n" }],
  },
  {
    folder: "new-flat",
    title: "Move to the new flat",
    icon: "📦",
    summary: "Out by the end of the month, with nothing broken",
    status: "Done",
    start: -75,
    due: -30,
    ago: 29,
    body: "## Updates\n\n- {-29} On track: The keys are handed over\n",
    pages: [{ title: "Moving list", ago: 30, body: "- [x] Hire the van\n- [x] Tell everybody the new address\n- [x] Read the meters\n- [x] Hand over the keys\n" }],
  },
];

/** The examples that were there before, so that they are not all of this minute. */
const OTHERS: Record<string, number> = {
  "projects/example-project/_project.md": 16,
  "projects/photo-organiser/_project.md": 11,
  "projects/photo-organiser/boards/brainstorm.canvas": 6,
  "projects/note-taking-study/_project.md": 7,
  "projects/note-taking-study/pages/related-work-notes.md": 10,
};

const DAY_MS = 86_400_000;
const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const LATELY: readonly Lately[] = [
  ["projects/river-report/pages/report-draft.md", { session: "preview-river", client: "claude-code" }, 140],
  ["projects/kitchen/pages/quotes.md", { session: "preview-kitchen", client: "codex" }, 190],
];

export function projectSamples(now = Date.now()): Samples {
  const files: Record<string, string> = {};
  const times: Record<string, number> = {};
  const day = (offset: number) => dayFrom(offset, new Date(now));
  const dated = (text: string) => text.replace(/\{(-?\d+)\}/g, (_, offset: string) => day(Number(offset)));
  let count = 0;
  const id = () => `01K5Y2SAMP0E0PR0JECT${String(++count).padStart(6, "0")}`;
  const put = (path: string, text: string, ago: number) => {
    files[path] = text;
    times[path] = Math.round(now - ago * DAY_MS);
  };
  const page = (path: string, head: string[], from: number, ago: number, body: string) =>
    put(path, `---\nid: ${id()}\n${head.join("\n")}\ncreated: ${day(from)}\nupdated: ${day(-Math.floor(ago))}\n---\n${dated(body)}`, ago);

  for (const p of PROJECTS) {
    const root = `projects/${p.folder}`;
    const props = [`  status: ${p.status}`, ...(p.health ? [`  health: ${p.health}`] : []), `  summary: ${p.summary}`, `  start: ${day(p.start)}`, ...(p.paused ? [`  paused_until: ${day(p.paused.until)}`, `  paused_for: ${p.paused.why}`] : []), ...(p.due === undefined ? [] : [`  due: ${day(p.due)}`])];
    page(`${root}/_project.md`, [`title: ${p.title}`, "type: project", "tags: [project]", `icon: ${p.icon}`, "props:", ...props], p.start, p.ago, p.body);
    for (const one of p.pages) page(`${root}/pages/${slug(one.title)}.md`, [`title: ${one.title}`, "type: page"], Math.min(p.start + 2, -Math.ceil(one.ago)), one.ago, one.body);
    if (p.board) {
      const nodes = p.board.cards.map((text, i) => ({ id: `c${i}`, type: "text", text, x: i * 300, y: 0, width: 220, height: 90, color: String(i + 4) }));
      const edges = nodes.slice(1).map((node, i) => ({ id: `e${i}`, fromNode: nodes[i]!.id, fromSide: "right", toNode: node.id, toSide: "left" }));
      put(`${root}/boards/${p.board.file}.canvas`, JSON.stringify({ nodes, edges }), p.board.ago);
    }
  }
  for (const [path, ago] of Object.entries(OTHERS)) times[path] = Math.round(now - ago * DAY_MS);
  return { files, times, lately: LATELY };
}
