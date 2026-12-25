import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { pageWebPictures, pictureName, pictureType } from "./web-pictures";

beforeEach(() => useWorkspace.setState({ toasts: [] }));

describe("a page's web pictures", () => {
  it("are kept in assets/ under their own name and linked from the page's folder", async () => {
    let path = "projects/trip/plan.md";
    const web = pageWebPictures(new MemoryVault({}), () => path, () => new Date(2026, 8, 24));
    const kept = await web.keep(await web.fetch("https://example.com/pics/Old%20harbour.jpg?w=900"));
    expect(kept).toBe("assets/old-harbour.svg");
    expect(web.link(kept)).toBe("../../assets/old-harbour.svg");
    // The page was moved while the picture was on its way.
    path = "plan.md";
    expect(web.link(kept)).toBe("assets/old-harbour.svg");
  });

  it("are named after the address, else the site, with the ending of what they are", () => {
    expect(pictureName("https://example.com/a/pic.php", "image/png")).toBe("pic.png");
    expect(pictureName("https://www.example.com/?id=9", "image/webp")).toBe("Picture from example.com.webp");
    expect(pictureName("https://example.com/%E0%A4%A", "image/gif")).toBe("Picture from example.com.gif");
    expect(pictureType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]))).toBe("image/png");
    expect(pictureType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(pictureType(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
  });

  it("are offered in a notice that can be taken away", () => {
    const web = pageWebPictures(new MemoryVault({}), () => "plan.md", () => new Date());
    const close = web.offer("This has 2 pictures from the web", "Keep them", () => {});
    expect(useWorkspace.getState().toasts).toMatchObject([{ text: "This has 2 pictures from the web", action: { label: "Keep them" } }]);
    close();
    expect(useWorkspace.getState().toasts).toEqual([]);
  });
});
