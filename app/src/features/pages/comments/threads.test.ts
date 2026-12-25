import { describe, expect, it } from "vitest";

import type { PageComment } from "../../../lib/vault/annotation-types";
import { cardSpot } from "./CommentCard";
import { threadsOf } from "./threads";

const said = (id: string, replyTo?: string): PageComment => ({ id, anchor: { section: "", nth: 1 }, text: id, author: "you", created: null, resolved: null, ...(replyTo ? { replyTo } : {}) });

describe("a page's threads", () => {
  it("put answers with their comment, and keep one whose comment is gone or that goes in a circle", () => {
    const threads = threadsOf([said("b", "a"), said("a"), said("c", "b"), said("d", "gone"), said("e", "f"), said("f", "e")]);
    const shape = threads.map(({ comment, answers }) => [comment.id, answers.map((c) => c.id)]);
    expect(shape).toEqual([["a", ["b", "c"]], ["d", []], ["e", []], ["f", []]]);
  });
});

describe("the card's place", () => {
  const box = { top: 100, bottom: 120, left: 300, edge: 700 };
  it("is beside the text where there is room, else under the words and inside the page", () => {
    expect(cardSpot(box, { left: 0, top: 0, width: 1200 })).toEqual({ left: 744, top: 92, width: 320 });
    expect(cardSpot(box, { left: 0, top: 0, width: 800 })).toEqual({ left: 300, top: 126, width: 320 });
    expect(cardSpot(box, { left: 200, top: 50, width: 300 })).toEqual({ left: 8, top: 76, width: 284 });
  });
});
