// Automations to start from. Each is a draft like one made by hand: it opens
// in the editor, and nothing is saved or on until the person says so.

import type { IconName } from "../../ui/Icon";
import { LIMITS } from "./draft";
import type { Draft } from "./types";

export interface Starter {
  id: string;
  icon: IconName;
  /** What it is for, in one line. */
  line: string;
  draft: Draft;
}

const app = (draft: Pick<Draft, "title" | "when" | "steps">): Draft => ({ ...draft, prompt: "", limits: { ...LIMITS }, withoutReview: false });

const TRIAGE = `Look at the notes in the Inbox. For each one, propose where it belongs:

- the project it fits, if one clearly does
- one or two tags that are already in use
- a clearer title, if it has none

Change nothing you are unsure about. Close with a short list of what you left alone, and why.`;

export const STARTERS: readonly Starter[] = [
  {
    id: "weekly-review",
    icon: "calendar-check",
    line: "A review page with your week filled in, every Friday afternoon.",
    draft: app({ title: "Weekly review", when: { kind: "time", every: "week", days: ["friday"], at: "16:00" }, steps: [{ kind: "fill", what: "weekly-review", into: "page" }] }),
  },
  {
    id: "inbox-triage",
    icon: "inbox",
    line: "The built-in chat proposes a home for each note in the Inbox.",
    draft: { ...app({ title: "Inbox triage", when: { kind: "time", every: "day", at: "17:00" }, steps: [{ kind: "ask", engine: "chat" }] }), prompt: TRIAGE },
  },
  {
    id: "sleeping-projects",
    icon: "moon",
    line: "Projects nothing has changed in for 30 days, in Monday's journal.",
    draft: app({ title: "Projects that sleep", when: { kind: "time", every: "week", days: ["monday"], at: "09:00" }, steps: [{ kind: "fill", what: "sleeping-projects", into: "journal" }] }),
  },
  {
    id: "link-suggestions",
    icon: "link",
    line: "Notes that name another note without linking to it, on a page.",
    draft: app({ title: "Link suggestions", when: { kind: "time", every: "week", days: ["sunday"], at: "10:00" }, steps: [{ kind: "fill", what: "link-suggestions", into: "page" }] }),
  },
  {
    id: "day-summary",
    icon: "journal",
    line: "What you did today, in the journal every evening.",
    draft: app({ title: "Summary of the day", when: { kind: "time", every: "day", at: "18:00" }, steps: [{ kind: "fill", what: "day-summary", into: "journal" }] }),
  },
];
