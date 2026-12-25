// Links whose address is not a web address: one to a place in the vault can be
// followed, and none loses its address when its words are copied or moved.

import { DOMParser, DOMSerializer } from "@milkdown/kit/prose/model";
import { expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
const drawn = () => [...editor.view.dom.querySelectorAll("a")].map((a) => a.getAttribute("href"));

it("draws a link to a place in the vault with its address, and none the window must not follow", () => {
  editor.open("[plan](kasten:note/01JPLAN#Risks) [web](https://example.com/a) [paper](zotero://select/1) [run](javascript:alert(1))\n");
  expect(drawn()).toEqual(["kasten:note/01JPLAN#Risks", "https://example.com/a", "", ""]);
});

it("keeps every address when the words are copied and put back", () => {
  editor.open("[plan](kasten:note/01JPLAN#Risks) [paper](zotero://select/1) [file](file:///tmp/a.pdf)\n");
  const { doc, schema } = editor.view.state;
  const box = document.createElement("div");
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
  const back = document.createElement("div");
  back.innerHTML = box.innerHTML;
  expect(DOMParser.fromSchema(schema).parse(back).toJSON()).toEqual(doc.toJSON());
});
