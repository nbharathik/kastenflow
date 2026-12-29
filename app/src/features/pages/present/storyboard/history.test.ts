import { describe, expect, it } from "vitest";

import { back, forward, startOf, stepTo } from "./history";

describe("undo in the storyboard", () => {
  it("takes back one thing at a time, and does it again", () => {
    const two = stepTo(stepTo(startOf("a"), "b", null, 0), "c", null, 1);
    expect(back(two).now).toBe("b");
    expect(back(back(two)).now).toBe("a");
    expect(back(back(back(two))).now).toBe("a");
    expect(forward(back(two)).now).toBe("c");
  });

  it("joins typing in one field until there is a pause, another field or another thing done", () => {
    let history = startOf("");
    for (const [i, now] of ["t", "ta", "tal"].entries()) history = stepTo(history, now, "title", i * 200);
    expect(back(history).now).toBe("");
    history = stepTo(history, "talk", "title", 5000);
    expect(back(history).now).toBe("tal");
    history = stepTo(history, "talk+", "point", 5100);
    expect(back(history).now).toBe("talk");
    history = stepTo(stepTo(history, "moved", null, 5200), "moved!", "point", 5300);
    expect(back(history).now).toBe("moved");
  });

  it("forgets what could be done again once something else is done, and a step that changes nothing is none", () => {
    const undone = back(stepTo(startOf("a"), "b", null, 0));
    expect(forward(stepTo(undone, "c", null, 1)).now).toBe("c");
    expect(stepTo(undone, "a", null, 1)).toBe(undone);
  });
});
