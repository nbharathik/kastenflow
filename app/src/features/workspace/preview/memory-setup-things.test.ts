import { describe, expect, it } from "vitest";

import { followKept, heldJson } from "./memory-setup-things";

const KEPT = [
  { path: "projects/trip/pages/plan.md", rel: "pages/plan.md" },
  { path: "projects/trip/diagrams/flow.drawio", rel: "diagrams/flow.drawio" },
];

describe("links in what a saved setup keeps", () => {
  it("lead to the copies, and a web address stays", () => {
    const web = "https://example.com/projects/trip/pages/plan";
    expect(followKept(`[[projects/trip/pages/plan]] ${web} [w](${web}) ![[flow.drawio]]`, KEPT)).toBe(`[[projects/{{slug}}/pages/plan]] ${web} [w](${web}) ![[projects/{{slug}}/diagrams/flow.drawio]]`);
  });

  it("stay as they are in code", () => {
    const code = "```\n[[projects/trip/pages/plan]]\n\n![[flow.drawio]]\n```\n`[[projects/trip/pages/plan]]`\n";
    expect(followKept(`${code}![[flow.drawio]]`, KEPT)).toBe(`${code}![[projects/{{slug}}/diagrams/flow.drawio]]`);
    const deck = JSON.parse(heldJson(JSON.stringify({ code: "projects/trip/pages/plan.md", text: code, src: "projects/trip/diagrams/flow.drawio.svg" }), "a.deck", 1, "Trip", KEPT)) as unknown;
    expect(deck).toEqual({ code: "projects/trip/pages/plan.md", text: code, src: "projects/{{slug}}/diagrams/flow.drawio.svg" });
  });
});
