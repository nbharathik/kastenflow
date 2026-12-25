// What a window loads before it can draw comes in a few files instead of a
// hundred small ones: a small file hardly compresses, and each one is a
// request of its own to the app. Modules go together when the same windows
// need them in the same way (at their start, or only later), so no window
// loads or runs what only another one uses. The views opened most (a page, a
// deck, a board, Home and the like) come the same way: what exactly the same
// of them need stands in one file.

import type { Plugin } from "vite";

/** What the bundler knows of a module; nothing is known of one outside the build. */
export type ModuleInfo = (id: string) => { importedIds: readonly string[]; dynamicallyImportedIds: readonly string[] } | null;

function walk(from: Iterable<string>, info: ModuleInfo, later: boolean, seen = new Set<string>()): Set<string> {
  const left = [...from];
  for (let id = left.pop(); id !== undefined; id = left.pop()) {
    if (seen.has(id)) continue;
    seen.add(id);
    const module = info(id);
    if (module) left.push(...module.importedIds, ...(later ? module.dynamicallyImportedIds : []));
  }
  return seen;
}

/** Where a module goes; whatever it imports is in the same file, or in one with more `needs`. */
interface Place {
  file: string;
  needs: number;
}

/** The file of every module that a window of `pages` (its name, then its page) needs at its start, or that one of `views` (its name, then
 * the modules it opens with) needs when it is opened. What is `apart` is a view's only by name: a package mentions it, nothing uses it
 * from there, and it loads by itself. */
export function startFileOf(pages: Record<string, string>, info: ModuleInfo, views: Record<string, readonly string[]> = {}, apart: RegExp | null = null): Map<string, Place> {
  const at = new Map<string, Place>();
  const windows = Object.entries(pages).map(([name, page]) => {
    const start = walk([page], info, false);
    return { name, start, ever: walk([page], info, true) };
  });
  const opened = Object.entries(views).map(([name, roots]) => ({ name, needed: walk(roots, info, false) }));
  // Another window that may come to need one part of a view must not load the view for it.
  const others = windows.filter((w) => !Object.values(views).flat().every((id) => w.ever.has(id)));
  for (const id of new Set(opened.flatMap((view) => [...view.needed]))) {
    const names = [...opened.filter((view) => view.needed.has(id)).map((view) => view.name), ...others.filter((w) => w.ever.has(id)).map((w) => `${w.name}-later`)];
    at.set(id, { file: names.join("-"), needs: names.length });
  }
  if (apart) for (const id of at.keys()) if (apart.test(id)) at.delete(id);
  // What a window starts with comes before any view.
  const before = opened.length + others.length;
  for (const id of new Set(windows.flatMap((w) => [...w.start]))) {
    const names = windows.flatMap((w) => (w.start.has(id) ? [w.name] : w.ever.has(id) ? [`${w.name}-later`] : []));
    const needs = windows.reduce((sum, w) => sum + (w.start.has(id) ? 2 : w.ever.has(id) ? 1 : 0), before);
    at.set(id, { file: names.join("-"), needs });
  }
  return at;
}

export function startFiles(pages: Record<string, string>, views: Record<string, readonly string[]> = {}, apart: RegExp | null = null): Plugin {
  let files: ReturnType<typeof startFileOf> | null = null;
  // What a module imports is needed wherever the module is, at least as soon: with the most needed first, every file's imports are
  // in the files before it, and no two files import each other.
  const most = Object.keys(pages).length * 3 + Object.keys(views).length;
  const place = (info: ModuleInfo) => {
    const lost = Object.values(views).flat().filter((id) => info(id) === null);
    if (lost.length > 0) throw new Error(`A view named in vite.config.ts is not in the build: ${lost.join(", ")}`);
    return startFileOf(pages, info, views, apart);
  };
  const groups = Array.from({ length: most }, (_, n) => ({
    priority: n + 1,
    name: (id: string, bundler: { getModuleInfo: ModuleInfo }) => {
      const at = (files ??= place((module) => bundler.getModuleInfo(module))).get(id);
      return at?.needs === n + 1 ? at.file : null;
    },
  }));
  // First of all, because a file takes along what its modules mention.
  if (apart) groups.push({ priority: most + 1, name: (id: string) => (apart.test(id) ? "apart" : null) });
  return {
    name: "kasten-start-files",
    apply: "build",
    config: () => ({ build: { rolldownOptions: { output: { codeSplitting: { groups } } } } }),
    buildStart() {
      files = null;
    },
  };
}
