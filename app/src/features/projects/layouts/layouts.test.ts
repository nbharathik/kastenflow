import type { Node } from "@milkdown/kit/prose/model";
import { afterEach, describe, expect, it } from "vitest";

import { columnsBlocks, makeEditor, shapeOf, type Harness } from "../../pages/editor/columns/harness";
import { openNote } from "../../pages/editor/session";
import { viewInHeading, viewLink } from "../../pages/editor/project-view";
import { fitsColumn, LAYOUTS, linkTargets, withLayout, type PageToLink } from "./layouts";

const TRIP: PageToLink = { link: "Trip", names: ["Trip", "projects/trip/_project"] };
const PAGES: PageToLink[] = ["Plan", "Budget", "People"].map((name) => ({ link: name, names: [name, `projects/trip/pages/${name.toLowerCase()}`] }));

const BODIES: Record<string, string> = {
  empty: "",
  plain: "Some words.\n\n- [ ] Buy a map\n* odd   bullet\n",
  "no last line end": "# Trip\n\nWords",
  "blank lines": "\n\nWords  \n\n\n",
  crlf: "# Trip\r\n\r\nWords\r\n",
  "own columns": "Before\n\n<!-- columns 30/70 -->\n\nA\n\n<!-- column -->\n\nB\n\n<!-- /columns -->\n\nAfter\n",
  "open code block": "```js\nlet a = 1;\n",
  "open comment": "Words\n\n<!-- a note\n\nmore\n",
  "a closed code block with column marks in it": "```\n<!-- columns -->\n```\n",
};

let open: Harness | undefined;
afterEach(async () => {
  await open?.destroy();
  open = undefined;
});

describe("layouts of a project's page", () => {
  for (const [name, body] of Object.entries(BODIES)) {
    for (const { id } of LAYOUTS) {
      it(`${id} keeps every byte of a page with ${name}, and does nothing the second time`, () => {
        const once = withLayout(body, id, TRIP, PAGES);
        expect(once).not.toBeNull();
        expect(once).toContain(body);
        expect(withLayout(once!, id, TRIP, PAGES)).toBeNull();
      });
    }
  }

  it("puts the text beside the board, and whole below it when it has columns of its own", () => {
    expect(withLayout("Words\n", "board-notes", TRIP)).toBe("<!-- columns 60/40 -->\n\n![[Trip#view:Board]]\n\n<!-- column -->\n\nWords\n\n<!-- /columns -->\n");
    expect(withLayout(BODIES["own columns"]!, "board-notes", TRIP)).toBe(`![[Trip#view:Board]]\n\n${BODIES["own columns"]}`);
    expect(fitsColumn(BODIES["open code block"]!)).toBe(false);
  });

  it("adds only what is missing when one layout follows another", () => {
    const both = withLayout(withLayout("Words\n", "board-notes", TRIP)!, "timeline-tasks", TRIP)!;
    expect(both.match(/!\[\[Trip#view:/g)).toHaveLength(3);
    expect(withLayout("![[Trip#view:Timeline]]\n\nWords\n", "timeline-tasks", TRIP)!.match(/view:Timeline/g)).toHaveLength(1);
    // However the project is named in it.
    expect(withLayout("![[projects/trip/_project#view:board|Trip]]\n", "board-notes", TRIP)).toBeNull();
    expect(withLayout("![[#view:Board]]\n", "board-notes", TRIP)).toBeNull();
  });

  it("links the sub-pages that are not on the page yet", () => {
    const next = withLayout("See [[Plan#Costs|the plan]] and [[projects/trip/pages/people|People]].\n", "sub-pages", TRIP, PAGES)!;
    expect(next).toContain("[[Budget]]");
    expect(next.match(/\[\[Plan/g)).toHaveLength(1);
    expect(next).not.toContain("[[People]]");
    expect(withLayout("[[Plan]] [[Budget]] [[People]]", "sub-pages", TRIP, PAGES)).toBeNull();
    expect(linkTargets("`[[Trip#view:Board]]`\n\n```\n[[Plan]]\n```\n").has("plan")).toBe(false);
  });

  it("opens in the editor as columns with the view and the text", async () => {
    open = await makeEditor();
    const text = withLayout("# Notes\n\nWords\n", "timeline-tasks", TRIP)!;
    openNote(open.crepe, text);
    const blocks = columnsBlocks(open.view().state.doc);
    expect(blocks.map(({ node }: { node: Node }) => shapeOf(node))).toEqual(["columns()[paragraph | heading,paragraph]"]);
  });

  it("tells a view from a heading", () => {
    expect(viewInHeading("view:Board")).toBe("Board");
    expect(viewInHeading("View: My table")).toBe("My table");
    expect(viewInHeading("view:")).toBeNull();
    expect(viewInHeading("Viewpoints")).toBeNull();
    expect(viewLink("projects/trip/_project|Trip", "Board")).toBe("projects/trip/_project#view:Board|Trip");
  });
});
