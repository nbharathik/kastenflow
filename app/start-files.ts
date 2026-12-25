// What a window loads before it can draw comes in a few files instead of a
// hundred small ones: a small file hardly compresses, and each one is a
// request of its own to the app. Modules go together when the same windows
// need them in the same way (at their start, or only later), so no window
// loads or runs what only another one uses.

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

/** The file of every module that a window of `pages` (its name, then its page) needs at its start. */
export function startFileOf(pages: Record<string, string>, info: ModuleInfo): Map<string, { file: string; needs: number }> {
  const at = new Map<string, { file: string; needs: number }>();
  const windows = Object.entries(pages).map(([name, page]) => {
    const start = walk([page], info, false);
    return { name, start, ever: walk([page], info, true) };
  });
  for (const id of new Set(windows.flatMap((w) => [...w.start]))) {
    const names = windows.flatMap((w) => (w.start.has(id) ? [w.name] : w.ever.has(id) ? [`${w.name}-later`] : []));
    const needs = windows.reduce((sum, w) => sum + (w.start.has(id) ? 2 : w.ever.has(id) ? 1 : 0), 0);
    at.set(id, { file: names.join("-"), needs });
  }
  return at;
}

export function startFiles(pages: Record<string, string>): Plugin {
  let files: ReturnType<typeof startFileOf> | null = null;
  // What a module imports is needed wherever the module is, at least as soon: with the most needed first, every file's imports are
  // in the files before it, and no two files import each other.
  const most = Object.keys(pages).length * 2;
  const groups = Array.from({ length: most }, (_, n) => ({
    priority: n + 1,
    name: (id: string, bundler: { getModuleInfo: ModuleInfo }) => {
      const at = (files ??= startFileOf(pages, (module) => bundler.getModuleInfo(module))).get(id);
      return at?.needs === n + 1 ? at.file : null;
    },
  }));
  return {
    name: "kasten-start-files",
    apply: "build",
    config: () => ({ build: { rolldownOptions: { output: { codeSplitting: { groups } } } } }),
    buildStart() {
      files = null;
    },
  };
}
