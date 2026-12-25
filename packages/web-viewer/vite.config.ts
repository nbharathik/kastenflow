import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

import { DECK_POLICY, deckFrame, keptFiles, licences, policy, sampleVault } from "./build/plugins.ts";

const root = dirname(fileURLToPath(import.meta.url));

/** This package has a second version for browsers that asks the page's document, which a worker has none of. */
function entities(): string {
  const parser = createRequire(createRequire(import.meta.url).resolve("mdast-util-from-markdown"));
  return join(dirname(parser.resolve("decode-named-character-reference")), "index.js");
}

const alias = { "decode-named-character-reference": entities() };
const sample = () => sampleVault(join(root, "../../fixtures/dev-vault"));
const licenceTexts = licences([{ name: "Lucide icons", file: join(root, "src/app/LICENSE-lucide.txt") }]);

export default defineConfig({
  root,
  // Relative, so that the page runs in any folder of a site.
  base: "./",
  resolve: { alias },
  plugins: [react(), sample(), policy(), deckFrame(join(root, "deck"), () => [react(), policy(DECK_POLICY), licenceTexts]), licenceTexts, keptFiles(join(root, "public"), join(root, "src/sw.ts"))],
  worker: { format: "es", plugins: () => [licenceTexts] },
  build: {
    target: "es2022",
    modulePreload: { polyfill: false },
    // Fonts stay files: the page's policy allows data: addresses for pictures only.
    assetsInlineLimit: 0,
  },
  server: { port: 1432, strictPort: true },
  preview: { port: 1432, strictPort: true },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}", "build/**/*.test.ts"] },
});
