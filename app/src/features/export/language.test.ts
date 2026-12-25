import { describe, expect, it } from "vitest";

import { isLanguage, languageName, languageOf } from "./language";
import { findLanguages, languages } from "./languages";

describe("the language of a page", () => {
  it("is read from its head, and an invalid one is no language", () => {
    expect(languageOf("---\ntitle: A\nlanguage: da\n---\n")).toBe("da");
    expect(languageOf('---\nlanguage: "pt-BR" # Brazil\n---\n')).toBe("pt-BR");
    for (const bad of ["danish please", "x", "da_DK", "1234", ""]) expect(languageOf(`---\nlanguage: ${bad}\n---\n`)).toBeNull();
    expect(isLanguage('da" onload="x')).toBe(false);
  });

  it("has a name, and an unknown tag stays as it is", () => {
    expect(languageName("da")).toBe("Danish");
    expect(languageName("not a tag")).toBe("not a tag");
  });
});

describe("the languages offered", () => {
  it("stand under their own names, once each", () => {
    const all = languages();
    expect(all.find((one) => one.tag === "da")).toEqual({ tag: "da", own: "Dansk", english: "Danish" });
    expect(new Set(all.map((one) => one.tag)).size).toBe(all.length);
    expect(languages("tlh")[0]!.tag).toBe("tlh");
  });

  it("are found by either name or the tag", () => {
    const tags = (query: string) => findLanguages(query).map((one) => one.tag);
    expect(tags("dansk")).toEqual(["da"]);
    expect(tags("Danish")).toEqual(["da"]);
    expect(tags("francais")).toContain("fr");
    expect(tags("mi")).toEqual(["mi"]);
    expect(tags("nothing like it")).toEqual([]);
  });
});
