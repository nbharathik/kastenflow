// Code the first window does not need to draw stays out of its bundle. A
// static import (`import x from "..."`) of one of these brings the whole
// module and everything under it into the first page; the build's budget
// (scripts/check-bundle.mjs) says how much, this says which import did it.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

/** Whether `text` imports `from` at the top of the file, not through `import("...")` and not for types only. */
const imports = (text: string, from: string) => new RegExp(`^import (?!type )[^;]*from "${from.replace(/[./]/g, "\\$&")}";`, "m").test(text);

describe("the first page's static imports", () => {
  it("do not carry the list of settings, the mind map, the palette's commands or the inbox and journal views", () => {
    expect(imports(source("../features/workspace/views/settings/jump.ts"), "./index"), "jump.ts reads names where Settings is drawn").toBe(false);
    expect(imports(source("../features/templates/kits.ts"), "../workspace/page/use-note-session"), "kits.ts flushes through open-page").toBe(false);
    expect(imports(source("./page-menu.tsx"), "../features/boards/page-map"), "the mind map loads when asked for").toBe(false);
    expect(imports(source("../features/workspace/shortcuts.ts"), "./overlays/commands"), "the commands load in a quiet moment").toBe(false);
    expect(imports(source("../features/home/actions.ts"), "../workspace/overlays/commands")).toBe(false);
    expect(imports(source("../features/shortcuts/editor-keys.ts"), "../workspace/overlays/commands")).toBe(false);
    expect(imports(source("./ViewOutlet.tsx"), "../features/inbox/Inbox")).toBe(false);
    expect(imports(source("./ViewOutlet.tsx"), "../features/journal/JournalView")).toBe(false);
  });
});
