// The guides lead somewhere: every link inside docs, the README and the website, to a file or to a heading in one, and every picture has
// words for people who cannot see it.

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");
const list = (folder, end) => readdirSync(join(root, folder), { recursive: true }).filter((name) => name.endsWith(end)).map((name) => join(root, folder, name));
const guides = [join(root, "README.md"), join(root, "CONTRIBUTING.md"), ...list("docs", ".md")];
const read = (file) => readFileSync(file, "utf8");
/** Without code, where brackets are no links. */
const prose = (text) => text.replaceAll(/^( *)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2`*[^\S\n]*$/gm, "").replaceAll(/(`+)[^`][\s\S]*?\1/g, (code) => " ".repeat(code.length));

/** The anchors of a page, made from its headings as GitHub makes them. */
function anchors(file) {
  const seen = new Map();
  const text = read(file).replaceAll(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\S\n]*$/gm, "");
  const found = [...text.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)].map(([, title]) => {
    const words = title.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, "$1").replaceAll(/[`*]/g, "");
    const slug = words.toLowerCase().replaceAll(/[^\p{L}\p{N}\p{M} _-]/gu, "").replaceAll(" ", "-");
    const times = seen.get(slug) ?? 0;
    seen.set(slug, times + 1);
    return times ? `${slug}-${times}` : slug;
  });
  return new Set([...found, ...[...text.matchAll(/<a (?:id|name)="([^"]+)"/g)].map((m) => m[1])]);
}

/** What is wrong with a link from a file, or null. */
function wrong(from, target) {
  if (/^[a-z][a-z+.-]*:/i.test(target)) return null;
  const [path, anchor] = decodeURI(target).split("#");
  const file = path ? resolve(dirname(from), path) : from;
  if (!existsSync(file)) return `${relative(root, from)}: there is no ${target}`;
  if (anchor && file.endsWith(".md") && !anchors(file).has(anchor)) return `${relative(root, from)}: no heading for ${target}`;
  return null;
}

test("every link between the guides leads somewhere", () => {
  const bad = guides.flatMap((file) => {
    const text = prose(read(file));
    const targets = [...text.matchAll(/\]\(<?([^)>\s]+)>?(?:\s+"[^"]*")?\)/g), ...text.matchAll(/\s(?:href|src|srcset)="([^"\s]+)"/g)].map((m) => m[1]);
    return targets.map((target) => wrong(file, target)).filter(Boolean);
  });
  assert.deepEqual(bad, []);
});

test("every link to a guide from the website and the app leads somewhere", () => {
  const files = [...list("site", ".html").filter((f) => !f.includes("live")), ...list("site/js", ".js"), ...list("app/src", ".ts"), ...list("app/src", ".tsx")];
  const bad = files.flatMap((file) =>
    [...read(file).matchAll(/\/blob\/(?:HEAD|main)\/((?:docs\/)?[\w./-]+\.md(?:#[\w-]+)?)/g)].map((m) => wrong(join(root, "README.md"), m[1])?.replace("README.md", relative(root, file))).filter(Boolean),
  );
  assert.deepEqual(bad, []);
});

test("every picture has words for people who cannot see it", () => {
  const bad = guides.flatMap((file) => {
    const text = prose(read(file));
    return [...text.matchAll(/!\[([^\]]*)\]\([^)]*\)/g)].filter((m) => m[1].trim().length < 8).map((m) => `${relative(root, file)}: ${m[0]}`)
      .concat([...text.matchAll(/<img\b[^>]*>/g)].filter((m) => !/\salt="[^"]+"/.test(m[0])).map((m) => `${relative(root, file)}: ${m[0]}`));
  });
  assert.deepEqual(bad, []);
});

test("every picture of the app is shown somewhere", () => {
  const site = ["site/index.html", ...list("site/partials", ".html")].map((file) => read(resolve(root, file))).join("\n");
  const words = guides.map(read).join("\n");
  // The website's build puts the guides' pictures beside its own.
  const shown = (folder, name) => site.includes(`img/${name}`) || words.includes(`${folder}/${name}`);
  for (const [folder, called] of [["site/img", "site/img"], ["docs/screenshots", "screenshots"]])
    for (const name of readdirSync(join(root, folder))) assert.ok(shown(called, name), `${folder}/${name}`);
});

test("the guide lists every other guide", () => {
  const guide = read(join(root, "docs/guide.md"));
  for (const name of readdirSync(join(root, "docs"))) if (name.endsWith(".md") && name !== "guide.md") assert.ok(guide.includes(`](${name})`), name);
});

test("the user guide stays a short start", () => {
  const words = read(join(root, "docs/guide.md")).split(/\s+/).filter(Boolean).length;
  assert.ok(
    words <= 1800,
    `docs/guide.md has ${words} words; it is what somebody new reads first. A paragraph about a feature goes into the guide of its subject: ` +
      "day.md (Home, Inbox, journal, tasks, calendar, reminders), projects.md, whiteboards.md (also diagrams), search.md (also All notes, collections, graph), " +
      "pages.md (writing, tabs, the panel beside a page), databases.md, slides.md, presenting.md, animations.md, papers.md, captures.md (the web), import.md, " +
      "chat.md, agents.md (also skills), automations.md, backup.md, on-your-phone.md, publishing.md, latex.md, plugins.md.",
  );
});
