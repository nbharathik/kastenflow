// What the browser preview starts with: what a new vault has,
// the core's starter templates and tags, plus its Welcome page and the
// example in fixtures/preview-vault, whose days are moved to lie around today. `?samples=dev` loads the dev
// vault's fuller samples instead, kept in memory only, for demos and
// screenshots. Loaded only when the preview is used.

import { isoDay } from "../../../lib/dates";
import { moveDays } from "./example-days";

const EXAMPLE = import.meta.glob<string>(
  [
    "../../../../../fixtures/preview-vault/**/*.md",
    "../../../../../fixtures/preview-vault/**/*.canvas",
    "../../../../../fixtures/preview-vault/**/*.deck",
    "../../../../../fixtures/preview-vault/tags/*.yaml",
  ],
  { query: "?raw", import: "default" },
);

const DEFAULTS = import.meta.glob<string>(["../../../../../crates/kasten-core/defaults/templates/*.md", "../../../../../crates/kasten-core/defaults/tags/*.yaml"], { query: "?raw", import: "default" });

const DEV = import.meta.glob<string>(
  [
    "../../../../../fixtures/dev-vault/**/*.md",
    "../../../../../fixtures/dev-vault/**/*.canvas",
    "../../../../../fixtures/dev-vault/**/*.deck",
    "../../../../../fixtures/dev-vault/**/*.bib",
    "../../../../../fixtures/dev-vault/tags/*.yaml",
    "../../../../../fixtures/dev-vault/sources/*.highlights.json",
  ],
  { query: "?raw", import: "default" },
);

/** The dev vault's sample PDFs, as URLs: read only when a reader opens one. */
const DEV_PDFS = import.meta.glob<string>("../../../../../fixtures/dev-vault/sources/*.pdf", { query: "?url", import: "default", eager: true });

/** The animations the sample page about them shows, as the gallery has them. */
const ANIMATIONS = import.meta.glob<string>(["../../../../../packages/animation/gallery/{pendulum,sorting}.animation.svg"], { query: "?raw", import: "default" });
const ANIMATION_PAGE = "library/living-pictures.md";

/** Where a bundled file sits in the vault. */
function inVault(key: string): string {
  for (const root of ["preview-vault/", "dev-vault/", "defaults/"]) {
    const at = key.indexOf(root);
    if (at >= 0) return key.slice(at + root.length);
  }
  return key;
}

async function read(files: Record<string, () => Promise<string>>): Promise<Record<string, string>> {
  const entries = await Promise.all(Object.entries(files).map(async ([key, load]) => [inVault(key), await load()] as const));
  return Object.fromEntries(entries);
}

/** The preview's first notes: a new vault's templates and tags, the Welcome page and the example, a project with what belongs to it. */
export async function loadSamples(today = isoDay(new Date())): Promise<Record<string, string>> {
  const [defaults, example, welcome] = await Promise.all([read(DEFAULTS), read(EXAMPLE), import("../../../../../crates/kasten-core/defaults/welcome.md?raw").then((m) => m.default)]);
  return { ...defaults, ...moveDays(example, today), "library/welcome-to-kasten.md": welcome };
}

/** The sample animations, by the name each has in assets/, and the page that shows them. */
export async function loadAnimations(): Promise<{ page: Record<string, string>; files: [string, string][] }> {
  const page = PREVIEW[`../../../../../fixtures/preview-vault/${ANIMATION_PAGE}`]!;
  const files = Object.entries(ANIMATIONS).map(async ([key, load]): Promise<[string, string]> => [key.split("/").pop()!, await load()]);
  return { page: { [ANIMATION_PAGE]: await page() }, files: await Promise.all(files) };
}

/** The dev vault's samples: pages, projects, a board, a PDF and its highlights. */
export function loadDevSamples(): Promise<Record<string, string>> {
  return read(DEV);
}

/** The dev vault's sample PDFs by vault path, each with how to read its bytes. */
export function devSources(): [string, () => Promise<Uint8Array>][] {
  return Object.entries(DEV_PDFS).map(([key, url]) => [inVault(key), async () => new Uint8Array(await (await fetch(url)).arrayBuffer())]);
}
