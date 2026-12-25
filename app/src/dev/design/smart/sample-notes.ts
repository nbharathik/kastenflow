// A few made-up notes for the starters to show on the design page. The days
// go with today, so there is always something soon and something past.

import { isoDay } from "../../../lib/dates";

export interface SampleNote {
  id: string;
  path: string;
  title: string;
  type: string;
  project: string | null;
  tags: string[];
  props: Record<string, unknown>;
  created: string;
  updated: string;
  excerpt: string;
  /** The text, which only `read` gives. */
  body: string;
}

const day = (from: number) => {
  const at = new Date();
  at.setDate(at.getDate() + from);
  return isoDay(at);
};

const doneDays = (...days: number[]) => days.map((n) => `- [x] ${day(n)}`).join("\n");

/** Title, tags, properties and text. */
const ROWS: [string, string[], Record<string, unknown>?, string?][] = [
  ["Send the abstract", ["deadline", "task", "tracked", "event"], { date: day(3), due: day(3), status: "Doing", event: "Papers" }, "- [ ] Ask Ana to read it\n- [x] Pick a title"],
  ["Camera-ready version", ["deadline", "task", "tracked"], { date: day(24), due: day(24), status: "To do", event: "Papers", announced: false }],
  ["Workshop in Lisbon", ["deadline", "event", "tracked", "countdown", "milestone"], { date: day(40), end: day(43), status: "To do", event: "Travel", place: "Lisbon", lat: 38.72, lon: -9.14 }],
  ["Rent the van", ["task", "tracked"], { date: day(-2), due: day(-2), status: "Done", event: "Travel" }],
  ["Book the train", ["task", "event", "tracked"], { date: day(0), due: day(0), status: "To do", event: "Travel" }],
  ["Mum’s birthday", ["countdown", "event"], { date: day(12) }],
  ["The day we moved in", ["countdown"], { date: day(-200) }],
  ["Read for twenty minutes", ["habit"], { days: [day(0), day(-1), day(-2), day(-4)], done: [day(0), day(-1), day(-2), day(-4)] }, doneDays(0, -1, -2, -4)],
  ["Walk outside", ["habit"], { days: [day(-1), day(-3), day(-5)], done: [day(-1), day(-3), day(-5)] }, doneDays(-1, -3, -5)],
  ["The Overstory", ["book"], { status: "Reading", author: "Richard Powers", rating: 4, pages: 502, page: 210 }],
  ["Piranesi", ["book"], { status: "Read", author: "Susanna Clarke", rating: 5, finished: day(-20) }],
  ["The Left Hand of Darkness", ["book"], { status: "To read", author: "Ursula K. Le Guin" }],
  ["Run 300 km", ["goal", "tracked"], { value: 184, now: 184, current: 184, target: 300, unit: "km", start: day(-90), due: day(80), status: "Doing" }],
  ["Save for the trip", ["goal"], { value: 900, now: 900, current: 900, target: 1200, unit: "€", due: day(35) }],
  ["Twelve books", ["goal"], { now: 7, goal: 12, unit: "books", by: day(6) }],
  ["Swim", ["goal"], { now: 1500, goal: 10000, step: 500, unit: "m" }],
  ["Porto", ["place", "city", "picture"], { place: "Porto", lat: 41.15, lon: -8.61, country: "Portugal", date: day(-60) }],
  ["Kyoto", ["place", "city", "picture"], { place: "Kyoto", lat: 35.01, lon: 135.77, country: "Japan", date: day(-300) }],
  ["Write the methods chapter", ["focus", "task", "tracked", "milestone"], { status: "Doing", date: day(9), due: day(9), event: "Thesis" }],
];

export function sampleNotes(): SampleNote[] {
  return ROWS.map(([title, tags, props = {}, body = ""], i) => {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return { id: `01SAMPLE${String(i).padStart(2, "0")}`, path: `library/${slug}.md`, title, type: "note", project: null, tags, props, created: `${day(-30 - i)}T09:00:00Z`, updated: `${day(-i)}T09:00:00Z`, excerpt: body.slice(0, 120), body };
  });
}
