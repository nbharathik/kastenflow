// How links, embeds and addresses go on naming a board that was renamed or
// moved, for the browser preview. Inside the app the core does this
// (crates/kasten-core/src/board/moving.rs).

import { retargetWith } from "./diagram-text";
import { readCanvas, writeCanvas } from "./memory-extras";

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export interface BoardNamed {
  path: string;
  title: string;
}

/** Rewrites a text's links to `was` so they go to the board at `next`; null when none did. A link by a bare name
 * follows only when no other board has that name. */
export function followBoard(was: BoardNamed, next: string, others: readonly BoardNamed[]): (text: string) => string | null {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const mine = (name: string) => !others.some((o) => same(nameOf(o.path), name) || same(`${o.title}.canvas`, name));
  const bare = [nameOf(was.path), `${was.title}.canvas`].filter(mine);
  const short = mine(nameOf(next)) ? nameOf(next) : next;
  return (text) => {
    const linked = retargetWith(text, (target) => (target === was.path ? next : bare.some((name) => same(name, target)) ? short : null)) ?? text;
    const out = linked.replace(/(kasten:board\/)([^\s?#)>"'\\\]|]+)/g, (all, start: string, path: string) => (decoded(path) === was.path ? start + next.split("/").map(encodeURIComponent).join("/") : all));
    return out === text ? null : out;
  };
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Rewrites the words and web addresses on every board; returns the boards that changed. */
export function followOnBoards(boards: Record<string, string>, follow: (text: string) => string | null): string[] {
  const changed: string[] = [];
  for (const [path, text] of Object.entries(boards)) {
    const canvas = readCanvas(text);
    let hits = 0;
    for (const node of canvas.nodes) {
      const key = node.type === "text" ? "text" : node.type === "link" ? "url" : null;
      const words = key && typeof node[key] === "string" ? follow(node[key]) : null;
      if (key === null || words === null) continue;
      node[key] = words;
      hits++;
    }
    if (hits === 0) continue;
    boards[path] = writeCanvas(canvas);
    changed.push(path);
  }
  return changed;
}
