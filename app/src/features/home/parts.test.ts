import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { HOME_PARTS, homeText, partNamed } from "./parts";

describe("Home's parts by name", () => {
  it("finds each by the name Home shows and by its short one", () => {
    for (const part of HOME_PARTS) {
      expect(partNamed(part.label)?.id).toBe(part.id);
      expect(partNamed(part.id)?.id).toBe(part.id);
    }
  });

  it("is not particular about how a name is written", () => {
    for (const name of ["To-dos", "to-dos", "Todos", "TODO", " to dos "]) expect(partNamed(name)?.id).toBe("todo");
    expect(partNamed("Favorites")?.id).toBe("favourites");
    expect(partNamed("needs YOU")?.id).toBe("needs");
  });

  it("knows no other names", () => {
    for (const name of ["Board", "Timeline", "Tasks", "", "-"]) expect(partNamed(name)).toBeNull();
  });

  it("tells the AI agents each of them, by the name that works", () => {
    const skill = readFileSync(join(import.meta.dirname, "../../../../skills/kasten/SKILL.md"), "utf8");
    const line = skill.split("\n").find((l) => l.startsWith("- **Home**")) ?? "";
    expect(HOME_PARTS.map((part) => part.label).filter((name) => !line.includes(name))).toEqual([]);
  });
});

describe("the text of a page that shows what Home shows", () => {
  it("has the line at the top and the usual parts in two columns", () => {
    expect(homeText(null)).toBe(
      [
        "![[#view:Quick note]]",
        "<!-- columns 65/35 -->",
        "![[#view:Go on with]]",
        "![[#view:Today]]",
        "<!-- column -->",
        "![[#view:Needs you]]",
        "![[#view:Projects]]",
        "![[#view:From earlier]]",
        "<!-- /columns -->\n",
      ].join("\n\n"),
    );
  });

  it("keeps the person's own parts, their order and the column each stands in", () => {
    expect(homeText(["recent", "schedule", "inbox", "side:recent"])).toBe(
      ["![[#view:Quick note]]", "<!-- columns 65/35 -->", "![[#view:Today]]", "<!-- column -->", "![[#view:Recent]]", "![[#view:Inbox]]", "<!-- /columns -->\n"].join("\n\n"),
    );
  });

  it("makes no columns for parts that all stand in one", () => {
    expect(homeText(["recent", "schedule"])).toBe("![[#view:Quick note]]\n\n![[#view:Recent]]\n\n![[#view:Today]]\n");
    expect(homeText([])).toBe("![[#view:Quick note]]\n");
  });
});
