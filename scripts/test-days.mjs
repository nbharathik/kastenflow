// The tests of everything that works with days, on three clocks: a day must
// be the same day at both ends of the date line, and where the clocks change.
// `pnpm -C app test:days`; more folders or files may be named after it.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "../app");
const ZONES = ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"];
const FOLDERS = [
  "src/lib/",
  "src/features/calendar/",
  "src/features/collections/",
  "src/features/dashboard/",
  "src/features/home/",
  "src/features/inbox/",
  "src/features/journal/",
  "src/features/library/",
  "src/features/pages/editor/repeat-todo",
  "src/features/panel/properties/",
  "src/features/projects/",
  "src/features/tags/",
  "src/features/tasks/",
  "src/features/templates/",
  "src/features/workspace/preview/",
  "src/ui/DateField",
];

const vitest = join(dirname(createRequire(join(app, "package.json")).resolve("vitest/package.json")), "vitest.mjs");
const more = process.argv.slice(2);
let failed = false;
for (const zone of ZONES) {
  console.log(`\nDays, with the clock in ${zone}`);
  const run = spawnSync(process.execPath, [vitest, "run", ...FOLDERS, ...more], { cwd: app, stdio: "inherit", env: { ...process.env, TZ: zone } });
  failed ||= run.status !== 0;
}
process.exit(failed ? 1 : 0);
