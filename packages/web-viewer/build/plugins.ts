// What the build adds: the page's policy, the list of files the service
// worker keeps, the licences of what is bundled, and the sample notes.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { build, type Plugin } from "vite";

/**
 * What the page may do. It connects to GitHub's API and to nothing else,
 * shows pictures only of its own and out of its own memory (a drawing as a
 * `data:` address, which belongs to no origin), runs only its
 * own scripts, and no text can become HTML or a script (trusted types).
 * A page cannot forbid frames by itself, so `main.tsx` refuses to run in one.
 */
export const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src https://api.github.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types kasten-viewer",
].join("; ");

export function policy(): Plugin {
  return {
    name: "viewer-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html) || /\sstyle=|<style/i.test(html)) throw new Error("the page has an inline script or style, which its policy would block");
        const page = html.replace(/(<meta charset="[^"]+" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />`);
        if (page === html) throw new Error("the page has no place for its policy");
        return page;
      },
    },
  };
}

/** Files only a page with a formula needs, and the sample notes. */
const LATER = /katex|KaTeX|sample/;
const NOT_KEPT = /^licences\.txt$|\.map$/;

/** The service worker as one file with no imports, which every browser that has them can start. */
async function serviceWorker(source: string): Promise<string> {
  const made = await build({
    configFile: false,
    logLevel: "warn",
    publicDir: false,
    build: { write: false, target: "es2022", rolldownOptions: { input: source, output: { format: "iife" } } },
  });
  const output = "output" in made ? made.output : Array.isArray(made) ? made[0]!.output : [];
  const [file] = output;
  if (output.length !== 1 || file?.type !== "chunk" || !file.code.includes("__PAGE__")) throw new Error("the service worker did not become one file with a place for its list");
  return file.code;
}

/** Builds the service worker, with the list of files that make up the page. */
export function keptFiles(publicFolder: string, source: string): Plugin {
  return {
    name: "viewer-kept-files",
    apply: "build",
    enforce: "post",
    async generateBundle(_, bundle) {
      const code = await serviceWorker(source);
      const contents = new Map<string, string | Uint8Array>();
      for (const [name, file] of Object.entries(bundle)) if (!NOT_KEPT.test(name)) contents.set(name, file.type === "chunk" ? file.code : file.source);
      for (const name of filesIn(publicFolder)) contents.set(name, readFileSync(join(publicFolder, name)));
      // Browsers that matter take woff2; the older kinds of the same fonts are never asked for.
      const names = [...contents.keys()].filter((name) => !/\.(?:woff|ttf)$/.test(name)).sort();
      const hash = createHash("sha256").update(code);
      for (const name of names) hash.update(name).update(contents.get(name)!);
      const page = {
        version: hash.digest("hex").slice(0, 12),
        first: ["./", ...names.filter((name) => !LATER.test(name) && name !== "index.html")],
        later: names.filter((name) => LATER.test(name)),
      };
      this.emitFile({ type: "asset", fileName: "sw.js", source: code.replaceAll("__PAGE__", () => JSON.stringify(page)) });
    },
  };
}

const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));

/** Writes the licence of every package whose code is in the page. */
export function licences(extra: { name: string; file: string }[]): Plugin {
  const found = new Map<string, { name: string; version: string; licence: string; text: string }>();
  return {
    name: "viewer-licences",
    apply: "build",
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) if (file.type === "chunk") for (const id of Object.keys(file.modules)) note(id);
      const parts = [...found.values()].sort((a, b) => a.name.localeCompare(b.name)).map(({ name, version, licence, text }) => `${name} ${version} (${licence})\n\n${text.trim()}`);
      for (const { name, file } of extra) parts.push(`${name}\n\n${readFileSync(file, "utf8").trim()}`);
      this.emitFile({ type: "asset", fileName: "licences.txt", source: `KastenFlow viewer uses this open source software.\n\n${parts.join(`\n\n${"-".repeat(72)}\n\n`)}\n` });
    },
    // The worker is bundled apart from the page; its modules pass through here too.
    transform(_, id) {
      note(id);
      return null;
    },
  };

  function note(id: string): void {
    const inside = /^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(id.replace(/\0/g, "").replaceAll("\\", "/"));
    if (!inside || found.has(inside[2]!)) return;
    const [, folder, name] = inside as unknown as [string, string, string];
    if (name === "vite" || !existsSync(join(folder, "package.json"))) return;
    const { version = "", license = "" } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { version?: string; license?: string };
    const file = readdirSync(folder).find((one) => /^licen[cs]e/i.test(one));
    if (!file) throw new Error(`${name} has no licence text to pass on`);
    found.set(name, { name, version, licence: license, text: readFileSync(join(folder, file), "utf8") });
  }
}

/** `virtual:sample-vault`: the project's sample notes, without what the viewer never shows. */
export function sampleVault(folder: string): Plugin {
  const NAME = "virtual:sample-vault";
  return {
    name: "viewer-sample-vault",
    resolveId: (id) => (id === NAME ? `\0${NAME}` : null),
    load(id) {
      if (id !== `\0${NAME}`) return null;
      const files: Record<string, string> = {};
      for (const path of filesIn(folder)) if (!/^(?:templates|\.)/.test(path)) files[path] = readFileSync(join(folder, path), "utf8").replace(/\r\n/g, "\n");
      return `export default ${JSON.stringify(files)}`;
    },
  };
}

