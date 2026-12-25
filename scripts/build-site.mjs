// Builds the website into _site: the page assembled from site/, its styles,
// scripts and pictures, the app's browser preview as the demo under demo/,
// and the phone viewer under app/. The Website workflow runs it; run it yourself to look first.
//
//   node scripts/build-site.mjs <owner/repository> [site URL] [--no-demo]
//
// The page's GitHub links name the repository, and its social preview needs
// the site's own address (https://<owner>.github.io/<repository>).
// --no-demo leaves the demo and the viewer out, for a quick look at the page
// alone.

import { execFileSync, execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

/** What the demo may load: its own files, pictures and files it makes
 * itself, and nothing from anywhere else. */
const DEMO_CSP = [
  "default-src 'self'",
  // The slide engine compiles WebAssembly; JavaScript eval stays blocked.
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Apply the demo's policy to the built page, refusing content it cannot protect. */
export function secureDemoPage(html) {
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) throw new Error("the demo's page has an inline script, which its policy would block");
  if (!html.includes("<head>")) throw new Error("the demo's page has no head for its security policy");
  return html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${DEMO_CSP}" />`);
}

/** Every page of the built demo gets the policy; none is published without. Gives back their names. */
export function secureDemo(folder) {
  const pages = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.x?html?$/i.test(entry.name))
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
  if (!pages.includes("index.html")) throw new Error("the demo has no index.html");
  for (const name of pages) {
    const file = join(folder, name);
    try {
      writeFileSync(file, secureDemoPage(readFileSync(file, "utf8")));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`, { cause: error });
    }
  }
  return pages;
}

/**
 * The phone viewer brings its own policy. It holds a person's token on an
 * address it shares with the demo, so a page without the strict one is not
 * published: scripts only of its own, no HTML from text, and GitHub's API as
 * the only place it can send anything to.
 */
export function checkViewerPage(html) {
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) throw new Error("the viewer's page has an inline script");
  if (!/<meta name="referrer" content="no-referrer"/.test(html)) throw new Error("the viewer's page does not hold its address back");
  const rules = policyOf(html);
  const needed = { "frame-src": "'self'", "default-src": "'none'", "script-src": "'self'", "style-src": "'self'", "connect-src": "https://api.github.com", "form-action": "'none'", "base-uri": "'none'", "require-trusted-types-for": "'script'" };
  for (const [name, value] of Object.entries(needed)) if (rules.get(name) !== value) throw new Error(`the viewer's policy must say ${name} ${value}`);
  // Pictures may stand in their own address: a drawing opened alone then belongs to no origin.
  for (const [name, value] of rules) if (/\*|unsafe|data:|https?:/.test(name === "img-src" ? value.replace(/\bdata:/, "") : value) && name !== "connect-src") throw new Error(`the viewer's policy is too open: ${name} ${value}`);
}

/** A page's one policy, by the name of each rule. */
function policyOf(html) {
  const policies = [...html.matchAll(/http-equiv="Content-Security-Policy" content="([^"]+)"/g)].map((m) => m[1]);
  if (policies.length !== 1) throw new Error("the viewer's page needs one policy");
  return new Map(policies[0].split(";").map((rule) => rule.trim().split(/\s+/)).map(([name, ...values]) => [name, values.join(" ")]));
}

/**
 * The frame that draws the slides of a deck runs an engine (WebAssembly) and
 * shares its address with the page that holds the token, so it may run only
 * the site's own scripts and send nothing anywhere else.
 */
export function checkDeckFrame(html) {
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) throw new Error("the slides' frame has an inline script");
  const rules = policyOf(html);
  const needed = { "default-src": "'none'", "script-src": "'self' 'wasm-unsafe-eval'", "connect-src": "'self'", "form-action": "'none'", "base-uri": "'none'" };
  for (const [name, value] of Object.entries(needed)) if (rules.get(name) !== value) throw new Error(`the policy of the slides' frame must say ${name} ${value}`);
  for (const [name, value] of rules) if (/\*|https?:/.test(value)) throw new Error(`the policy of the slides' frame is too open: ${name} ${value}`);
}

/** Runs a pnpm command; on Windows pnpm is a .cmd shim, which Node starts only through a shell. */
function pnpm(...args) {
  if (process.platform === "win32") execSync(["pnpm", ...args].join(" "), { stdio: "inherit" });
  else execFileSync("pnpm", args, { stdio: "inherit" });
}

/** Puts each `<!-- include <file> -->` in place. A section may include its own
 * parts, as the banner includes its views; `read(file)` gives a file's text. */
export function includePartials(text, read, depth = 0) {
  if (depth > 3) throw new Error("site partials include each other too deeply");
  return text.replace(/<!-- include (\S+) -->/g, (_, file) => includePartials(read(file).trimEnd(), read, depth + 1));
}

/** The program inside an animation of the gallery, as HTML with a little colour, so that the page shows the very program it runs. */
export function animationCode(svg) {
  const code = /<kasten:code[^>]*><!\[CDATA\[\n?([\s\S]*?)\n?\]\]>/.exec(svg)?.[1].trim();
  if (!code) throw new Error("the animation has no program");
  const safe = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const kinds = /("[^"]*"|`[^`]*`)|\b(const|let|return)\b|\b(\d+(?:\.\d+)?)\b/g;
  let out = "";
  let from = 0;
  for (const m of code.matchAll(kinds)) {
    out += `${safe(code.slice(from, m.index))}<span class="${m[1] ? "c-str" : m[2] ? "c-key" : "c-num"}">${safe(m[0])}</span>`;
    from = m.index + m[0].length;
  }
  return out + safe(code.slice(from));
}

function main() {
  const args = process.argv.slice(2);
  const demo = !args.includes("--no-demo");
  const [repo, site] = args.filter((a) => !a.startsWith("--"));
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error("usage: build-site.mjs <owner/repository> [site URL] [--no-demo]");
    process.exit(2);
  }
  const [owner, name] = repo.split("/");
  const home = (site ?? `https://${owner.toLowerCase()}.github.io/${name}`).replace(/\/+$/, "");

  const out = "_site";
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);

  if (demo) {
    // A relative base serves the demo from any folder, such as /<repository>/demo/.
    pnpm("-C", "app", "exec", "vite", "build", "--base", "./", "--outDir", `../${out}/demo`, "--emptyOutDir");
    // The demo holds only its own files, as the app does: GitHub Pages sends
    // no policy of its own, so each page carries one.
    secureDemo(join(out, "demo"));

    pnpm("-C", "packages/web-viewer", "exec", "vite", "build", "--outDir", `../../${out}/app`, "--emptyOutDir");
    checkViewerPage(readFileSync(join(out, "app", "index.html"), "utf8"));
    checkDeckFrame(readFileSync(join(out, "app", "deck", "index.html"), "utf8"));
  }

  // The page: site/index.html with its sections put in place.
  const read = (file) => {
    const path = join("site", file);
    if (!existsSync(path)) throw new Error(`the site includes ${file}, which does not exist`);
    return readFileSync(path, "utf8");
  };
  let page = includePartials(readFileSync("site/index.html", "utf8"), read);
  page = page.replace(/<!-- animation-code ([\w-]+) -->/g, (_, name) => animationCode(readFileSync(`packages/animation/gallery/${name}.animation.svg`, "utf8")));
  const scripts = readdirSync("site/js").map((file) => readFileSync(join("site/js", file), "utf8")).join("\n");
  page = page.replace("<!-- icons -->", iconSymbols(page, scripts));
  page = page.replaceAll("__REPO__", repo).replaceAll("__SITE__", home);
  if (/__[A-Z]+__/.test(page)) throw new Error("the page has a placeholder this script does not fill");
  writeFileSync(join(out, "index.html"), page);

  for (const dir of ["css", "js", "img", "live"]) cpSync(join("site", dir), join(out, dir), { recursive: true });
  for (const file of ["logo-tile.svg", "social-preview.png"]) cpSync(join("docs/brand", file), join(out, "img", file));
  for (const file of readdirSync("docs/screenshots").filter((f) => f.endsWith(".webp"))) cpSync(join("docs/screenshots", file), join(out, "img", file));
  cpSync("app/src/ui/LICENSE-lucide.txt", join(out, "LICENSE-lucide.txt"));

  console.log(`Built ${out} for ${home}/${demo ? "" : " (without the demo and the viewer)"}`);
}

/** An SVG <symbol> for each of the app's icons the page or its scripts use
 * as `#i-<name>` and the page does not draw itself. */
function iconSymbols(html, scripts) {
  const icons = new Map();
  for (const [, key, parts] of readFileSync("app/src/ui/icons.ts", "utf8").matchAll(/^\s*"([\w-]+)": (\[.*\]),$/gm)) icons.set(key, JSON.parse(parts));
  const own = new Set([...html.matchAll(/id="i-([\w-]+)"/g)].map((m) => m[1]));
  const used = [...new Set([...`${html}\n${scripts}`.matchAll(/#i-([a-z][\w-]*)/g)].map((m) => m[1]))].filter((key) => !own.has(key)).sort();
  const symbols = used.map((key) => {
    const parts = icons.get(key);
    if (!parts) throw new Error(`the page uses an icon the app does not have: ${key}`);
    const body = parts.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
    return `<symbol id="i-${key}" viewBox="0 0 24 24">${body}</symbol>`;
  });
  return `<!-- Icons: Lucide (ISC licence, LICENSE-lucide.txt), https://lucide.dev -->\n${symbols.join("\n")}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
