import { beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { QUESTIONS_TAG, talkPart, writeQuestions } from "./show-questions";

const from = new Date(2026, 2, 4, 16, 5).getTime();
const report = {
  title: "Tool use",
  from,
  to: from + 125_000,
  questions: [{ text: "Why not\n# always?", slide: "3. The loop" }, { text: "Cost?", slide: null }],
  slides: [{ name: "3. The | loop", ms: 65_000 }],
};

beforeEach(() => useWorkspace.setState({ notes: [] } as never));

describe("the questions of a talk", () => {
  it("are to-dos with their slide, and the time of each slide", () => {
    expect(talkPart(report)).toBe(
      "## Talk on 2026-03-04 16:05\n\n- [ ] Why not # always?\n  - Slide 3. The loop\n- [ ] Cost?\n\nThe talk took 2:05.\n\n| Slide | Time |\n| --- | --- |\n| 3. The \\| loop | 1:05 |\n",
    );
  });

  it("make a page in the deck's project the first time, and are added to it after that", async () => {
    const meta = { path: "projects/talk/questions-tool-use.md", title: "Questions: Tool use", tags: [QUESTIONS_TAG] };
    const create = vi.fn(() => Promise.resolve({ meta }));
    const append = vi.fn(() => Promise.resolve({}));
    useWorkspace.setState({ create, client: { append } } as never);
    expect(await writeQuestions("projects/talk/deck.deck", report)).toBe("Questions: Tool use");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ project: "talk", title: "Questions: Tool use" }), false);
    useWorkspace.setState({ notes: [meta] } as never);
    await writeQuestions("projects/talk/deck.deck", report);
    expect(create).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(meta.path, expect.stringContaining("Cost?"));
  });

  it("are not lost when the page cannot be made", async () => {
    useWorkspace.setState({ create: () => Promise.resolve(null) } as never);
    await expect(writeQuestions("deck.deck", report)).rejects.toThrow();
  });
});
