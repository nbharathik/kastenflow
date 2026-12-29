// A picture seen before keeps its room while it loads.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
const picture = () => editor.view.dom.querySelector<HTMLImageElement>(".milkdown-image-block img")!;

describe("the room of a picture", () => {
  it("is that of the last time, until the picture is there", () => {
    const text = "![A lake](assets/lake.jpg)\n\nBelow.\n";
    editor.open(text);
    expect(picture().style.aspectRatio).toBe("");
    Object.defineProperties(picture(), { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } });
    picture().dispatchEvent(new Event("load"));

    editor.open("Another page.\n");
    editor.open(text);
    expect(picture().style.aspectRatio).toBe("800 / 600");
    expect(picture().style.width).toBe("800px");
    picture().dispatchEvent(new Event("error"));
    expect(picture().style.aspectRatio).toBe("");
    expect(picture().style.width).toBe("");
    expect(editor.save()).toBe(text);
  });
});
