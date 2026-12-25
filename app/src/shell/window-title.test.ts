// The window's title names what the focused pane shows.

import { describe, expect, it } from "vitest";

import type { BoardInfo, NoteMeta } from "../lib/vault/types";
import { titleFor } from "./window-title";

const notes = [{ path: "library/trip.md", title: "Trip plan", kind: "page" } as NoteMeta];
const boards = [{ path: "boards/ideas.canvas", title: "Ideas" } as BoardInfo];

describe("window title", () => {
  it("names the page, board or view open", () => {
    expect(titleFor({ view: "page", path: "library/trip.md" }, notes, boards)).toBe("Trip plan · KastenFlow");
    expect(titleFor({ view: "boards", path: "boards/ideas.canvas" }, notes, boards)).toBe("Ideas · KastenFlow");
    expect(titleFor({ view: "journal" }, notes, boards)).toBe("Journal · KastenFlow");
    expect(titleFor({ view: "home" }, notes, boards)).toBe("Home · KastenFlow");
    expect(titleFor({ view: "page", path: "library/gone.md" }, notes, boards)).toBe("KastenFlow");
  });

  it("names a file whose plugin is off by the file, and the plugin's view by the plugin", () => {
    expect(titleFor({ view: "plugin:latex", path: "library/latex/my-thesis.tex" }, notes, boards)).toBe("my thesis · KastenFlow");
    expect(titleFor({ view: "plugin:latex" }, notes, boards)).toBe("LaTeX · KastenFlow");
  });

  it("names an open deck or diagram by its own title, and the other views by their names", () => {
    const files = [
      { path: "library/talk.deck", title: "Q3 talk" },
      { path: "library/flow.drawio", title: "Login flow" },
    ];
    expect(titleFor({ view: "slides", path: "library/talk.deck" }, notes, boards, files)).toBe("Q3 talk · KastenFlow");
    expect(titleFor({ view: "plugin:diagrams", path: "library/flow.drawio" }, notes, boards, files)).toBe("Login flow · KastenFlow");
    expect(titleFor({ view: "slides" }, notes, boards, files)).toBe("Slides · KastenFlow");
    for (const [view, name] of [["highlights", "Highlights"], ["tags", "Tags"], ["graph", "Graph"]] as const) {
      expect(titleFor({ view }, notes, boards, files)).toBe(`${name} · KastenFlow`);
    }
  });
});
