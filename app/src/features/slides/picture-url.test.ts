import { afterEach, describe, expect, it, vi } from "vitest";

const readStillWith = vi.hoisted(() => vi.fn());
vi.mock("@kasten-slides/react", () => ({ readStillWith, isAnimationPath: (path: string) => path.endsWith(".animation.svg") }));

import { keepFileUrl } from "../../lib/vault/file-url";
import type { AnimationDoc } from "../../lib/vault/types";
import { pictureUrl } from "./picture-url";

afterEach(() => readStillWith.mockClear());

describe("pictureUrl", () => {
  it("lets the still of an animation be read through the vault, and leaves other pictures alone", async () => {
    keepFileUrl("assets/swing.animation.svg", "blob:swing");
    keepFileUrl("assets/a.png", "blob:a");
    const animation = vi.fn(async () => ({ text: "<svg/>" }) as AnimationDoc);
    expect(pictureUrl({ animation }, "assets/a.png")).toBe("blob:a");
    expect(readStillWith).not.toHaveBeenCalled();
    expect(pictureUrl({ animation }, "assets/swing.animation.svg")).toBe("blob:swing");
    const [url, read] = readStillWith.mock.calls[0]! as [string, () => Promise<string>];
    expect(url).toBe("blob:swing");
    expect(await read()).toBe("<svg/>");
    expect(animation).toHaveBeenCalledWith("assets/swing.animation.svg");
  });
});
