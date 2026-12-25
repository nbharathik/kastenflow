// Living animations for a host that only keeps images: the file is one of them. For the host in memory and for a folder of pictures; the
// app has its own, which knows more (the files an input names, what was allowed on this computer).

import { isAnimationPath } from "../../animation/use.ts";
import type { AnimationEntry, AnimationHost } from "../animation-host.ts";
import type { SlidesHost } from "../host.ts";

/** `replace` writes other bytes to a kept file; without it the host offers no changes. Loads nothing until the first animation is asked for. */
export function animationsOnImages(host: Pick<SlidesHost, "addImage" | "readImage" | "images" | "imageUrl">, replace?: (path: string, bytes: Uint8Array) => void | Promise<void>): AnimationHost {
  const known = new Set<string>();
  const listeners = new Set<(paths: string[]) => void>();
  const file = () => import("@kasten-slides/animation/file");
  const textAt = async (path: string): Promise<string> => {
    const url = host.imageUrl(path);
    const bytes = host.readImage ? await host.readImage(path) : url ? new Uint8Array(await (await fetch(url)).arrayBuffer()) : undefined;
    if (!bytes) throw new Error(`There is no animation at ${path}.`);
    return new TextDecoder().decode(bytes);
  };
  return {
    async open(path) {
      const text = await textAt(path);
      const { code } = (await file()).readAnimation(text);
      return { text, inputs: {}, known: known.has(code), hash: text };
    },
    async allow(_path, text) {
      known.add((await file()).readAnimation(text).code);
    },
    watch(onChange) {
      listeners.add(onChange);
      return () => void listeners.delete(onChange);
    },
    async list() {
      const { readAnimation } = await file();
      const entries: AnimationEntry[] = [];
      for (const { path } of (await host.images?.()) ?? []) {
        if (!isAnimationPath(path)) continue;
        try {
          const { settings, width, height } = readAnimation(await textAt(path));
          entries.push({ path, title: settings.title, description: settings.description ?? null, width, height, steps: Math.max(settings.steps?.length ?? 1, 1) });
        } catch {
          // A file with this ending that is no animation is a picture like any other.
        }
      }
      return entries;
    },
    async create({ title, text }) {
      known.add((await file()).readAnimation(text).code);
      const name = title.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "animation";
      return host.addImage(`${name}.animation.svg`, new TextEncoder().encode(text), { source: "file" });
    },
    ...(replace
      ? {
          async change(path, change, hash) {
            const before = await textAt(path);
            if (hash !== undefined && hash !== before) throw new Error("This animation changed since it was opened.");
            const { editAnimation } = await file();
            const text = editAnimation(before, change);
            if (change.code !== undefined) known.add(change.code);
            await replace(path, new TextEncoder().encode(text));
            for (const listener of [...listeners]) listener([path]);
            return text;
          },
        }
      : {}),
  };
}
