import { describe, expect, it } from "vitest";

import { pageLanguage, readPage } from "./index";

describe("the language of a page", () => {
  it("is said when its words are clear, and not for code or a few words", () => {
    expect(pageLanguage(readPage("## Der Weg\n\nDas ist der Weg, und er ist **nicht** weit von der Stadt, wir gehen auf ihm."))).toBe("de");
    expect(pageLanguage(readPage("This is the way that we take, and it is not far from the town."))).toBe("en");
    expect(pageLanguage(readPage("Milk, eggs"))).toBeUndefined();
    expect(pageLanguage(readPage("```\nthe and of to in is that for with are this\n```"))).toBeUndefined();
  });
});
