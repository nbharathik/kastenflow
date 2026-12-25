// The ready-made parts as the menus and the panel list them: an agenda, a timeline, steps and so on. The engine draws them (`add_part`),
// as groups of ordinary text and thin lines in the theme's type and colours, with words to write over.

import type { PartKind } from "@kasten-slides/wasm";

export type BlockKind = PartKind;

export interface BlockSpec {
  kind: BlockKind;
  label: string;
  description: string;
  keywords: readonly string[];
  /** The size it takes beside other things, as a share of the slide's width and height. */
  size: { w: number; h: number };
}

/** The parts, in the order they are listed. */
export const BLOCKS: readonly BlockSpec[] = [
  { kind: "agenda", label: "Agenda", description: "The parts of the talk, numbered", keywords: ["contents", "outline", "list", "numbered"], size: { w: 0.6, h: 0.5 } },
  { kind: "timeline", label: "Timeline", description: "Dates along a line, each with what happened", keywords: ["roadmap", "history", "dates", "milestones", "schedule"], size: { w: 0.85, h: 0.35 } },
  { kind: "steps", label: "Steps", description: "What is done first, second and third", keywords: ["process", "how to", "stages", "procedure", "numbered"], size: { w: 0.85, h: 0.4 } },
  { kind: "comparison", label: "Comparison", description: "Two or three things side by side, each with its points", keywords: ["versus", "vs", "before after", "pros cons", "two columns"], size: { w: 0.8, h: 0.5 } },
  { kind: "two-by-two", label: "2 by 2", description: "Four fields around a cross", keywords: ["matrix", "quadrant", "four", "grid", "swot", "2x2"], size: { w: 0.75, h: 0.6 } },
  { kind: "team", label: "Team", description: "People, each with a picture, a name and a role", keywords: ["people", "staff", "about us", "members"], size: { w: 0.8, h: 0.5 } },
  { kind: "quote", label: "Quote", description: "Somebody's words and who said them", keywords: ["testimonial", "saying", "citation"], size: { w: 0.7, h: 0.4 } },
  { kind: "key-number", label: "Key number", description: "One large figure and what it counts", keywords: ["statistic", "kpi", "figure", "metric", "percent", "big number"], size: { w: 0.5, h: 0.4 } },
];

export const blockSpec = (kind: BlockKind): BlockSpec => BLOCKS.find((block) => block.kind === kind) as BlockSpec;
