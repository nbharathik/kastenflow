import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../../lib/vault/types";
import { needsOf, readNeed, type NeedFacts } from "./model";

const TODAY = "2026-03-10";
const note = (path: string, title: string, over: Partial<NoteMeta> = {}) => ({ path, title, kind: "page", icon: null, tags: [], props: {}, project: null, parent: null, id: null, modified: 1, created: null, ...over }) as unknown as NoteMeta;
const facts = (over: Partial<NeedFacts> = {}): NeedFacts => ({ notes: [], projects: [], unsaved: [], sync: null, agents: null, today: TODAY, ...over });

describe("“Needs you”", () => {
  it("is empty when nothing waits", () => {
    expect(needsOf(facts({ agents: { changes: 5, waiting: 0 }, sync: { state: "upToDate", tone: "ok", label: "", detail: "", action: null } }))).toEqual([]);
  });

  it("lists the most pressing first, one line and one button each", () => {
    const page = note("library/a.md", "Paper");
    const trip = note("projects/trip/_project.md", "Trip", { kind: "project", props: { review_after: TODAY } });
    const later = note("projects/x/_project.md", "Later", { kind: "project", props: { review_after: "2026-03-11" } });
    const over = note("projects/y/_project.md", "Over", { kind: "project", props: { review_after: TODAY, status: "Done" } });
    const found = needsOf(
      facts({
        notes: [page, note("inbox/c.md", "Card", { kind: "card" })],
        projects: [trip, later, over],
        unsaved: ["library/a.md"],
        sync: { state: "attention", tone: "failing", label: "Needs attention", detail: "GitHub did not take your sign-in.", action: { id: "signIn", label: "Sign in" } },
        agents: { changes: 5, waiting: 2 },
      }),
    );
    expect(found.map((n) => [n.text, n.act])).toEqual([
      ["“Paper” is not saved yet", "Open"],
      ["GitHub did not take your sign-in.", "Sign in"],
      ["2 changes by agents wait for you", "Review"],
      ["“Trip” is due for a review", "Open"],
      ["1 note waits in the Inbox", "Sort"],
    ]);
  });

  it("never says from before that a page is unsaved", () => {
    const [unsaved] = needsOf(facts({ unsaved: ["library/a.md"] }));
    expect(readNeed(unsaved)).toBeNull();
    const [agents] = needsOf(facts({ agents: { changes: 1, waiting: 1 } }));
    expect(readNeed(JSON.parse(JSON.stringify(agents)))).toEqual(agents);
  });
});
