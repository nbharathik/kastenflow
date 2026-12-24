// Taking a commit back can be refused, when a page it touched changed since. A
// notice that does not look at the answer says "Took it back" although nothing
// was undone. So no feature asks the vault for it on its own: a notice's Undo is
// `undoCommitted`, and a button that shows its own answer uses `takeBack`.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => existsSync(join(dir, "main.tsx")))!;

/** What may call it: the helper, and the undo of a session's undo, which counts what it took back and hands the conflict on. */
const MAY = ["features/workspace/take-back.ts", "features/review/session-undo.ts"];

/** Stand-ins for the vault, and what helps a test. */
const NOT_THE_APP = /(^|\/)(preview|demo|dev|test|test-support|lib\/vault)\/|\.test\.tsx?$|testing\.tsx?$/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) ? [relative(SRC, path).replaceAll("\\", "/")] : [];
  });
}

const callers = () => files(SRC).filter((path) => !NOT_THE_APP.test(path) && /\.\s*undoCommit\(/.test(readFileSync(join(SRC, path), "utf8")));

it("only the shared helper asks the vault to take a commit back", () => {
  expect(callers().sort()).toEqual([...MAY].sort());
});
