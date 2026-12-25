// Writes the page with one of everything (`fixtures/exports/vault`) in every format, as the app does it in the browser preview, so
// that the files can be opened and looked at:
//
//   pnpm -C app dev --port 1434
//   node scripts/export-everything.mjs <folder> [url=http://localhost:1434] [--dark] [--only pdf,word,html,markdown] [--project]
//
// Ends with 1 when a format cannot be written or the page says something went wrong. Needs Playwright with Chromium; a global install
// works too.

import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0;
const [dark, project] = [flag("--dark"), flag("--project")];
const at = args.indexOf("--only");
const formats = at < 0 ? ["pdf", "word", "html", "markdown"] : args.splice(at, 2)[1].split(",");
const [folder, base = "http://localhost:1434"] = args;
if (!folder) {
  console.error("Say which folder the files go to.");
  process.exit(2);
}

const root = fileURLToPath(new URL("../fixtures/exports/vault", import.meta.url));
const filesIn = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? filesIn(join(dir, name)) : [join(dir, name)]));
const files = Object.fromEntries(filesIn(root).map((path) => [relative(root, path).split(sep).join("/"), readFileSync(path).toString("base64")]));

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    return createRequire(`${execSync("npm root -g").toString().trim()}/`)("playwright");
  }
}
const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
let bad = 0;
page.on("pageerror", (error) => {
  bad++;
  console.error(String(error));
});
await page.goto(base);
await page.waitForLoadState("networkidle");

for (const format of formats) {
  const made = await page.evaluate(
    async ({ files, format, dark, project }) => {
      const { MemoryVault } = await import("/src/features/workspace/preview/memory-vault.ts");
      const { draftSvg } = await import("/src/features/workspace/preview/draft-svg.ts");
      const { collectPages } = await import("/src/features/export/collect/index.ts");
      const { write } = await import(`/src/features/export/${format}/index.ts`);
      const bytes = (path) => Uint8Array.from(atob(files[path]), (c) => c.charCodeAt(0));
      const text = (path) => new TextDecoder().decode(bytes(path));
      const paths = Object.keys(files);
      class Vault extends MemoryVault {
        async readAsset(path) {
          return files[path] ? bytes(path) : super.readAsset(path);
        }
        async readSource(path) {
          return files[path] ? bytes(path) : super.readSource(path);
        }
        async sources() {
          return paths.filter((p) => p.endsWith(".pdf")).map((path) => ({ path, title: path.replace(/^.*\/|\.pdf$/g, ""), highlights: 0, bytes: bytes(path).length, modified: 0 }));
        }
      }
      const vault = new Vault(Object.fromEntries(paths.filter((p) => /\.(md|yaml|canvas|deck|bib)$/.test(p)).map((p) => [p, text(p)])));
      for (const path of paths.filter((p) => p.endsWith(".drawio"))) {
        (vault.data.diagrams ??= {})[path] = text(path);
        (vault.data.drawings ??= {})[`${path}.svg`] = draftSvg(text(path)) ?? "";
      }
      const theme = dark ? "dark" : "light";
      const list = project ? paths.filter((p) => p.endsWith(".md")).sort().map((path, i) => ({ path, depth: i ? 1 : 0 })) : [{ path: "library/everything.md", depth: 0 }];
      const began = performance.now();
      try {
        const set = await collectPages(vault, await vault.list(), list, "One of everything", { theme, comments: true, facts: true });
        const written = await write(set, { format, theme, paper: "a4", comments: true, facts: true }, {});
        const as64 = (data) => {
          let out = "";
          for (let i = 0; i < data.length; i += 32768) out += String.fromCharCode(...data.subarray(i, i + 32768));
          return btoa(out);
        };
        return { ms: Math.round(performance.now() - began), missed: set.missed, files: written.files.map((f) => ({ name: f.name, data: as64(f.bytes) })) };
      } catch (error) {
        return { error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
      }
    },
    { files, format, dark, project },
  );
  if (made.error) {
    bad++;
    console.error(`${format}: ${made.error}`);
    continue;
  }
  for (const file of made.files) {
    const path = join(folder, format, file.name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(file.data, "base64"));
  }
  console.log(`${format}: ${made.files.length} ${made.files.length === 1 ? "file" : "files"} in ${made.ms} ms${made.missed.length ? `, missed: ${made.missed.join(" ")}` : ""}`);
}
await browser.close();
process.exit(bad ? 1 : 0);
