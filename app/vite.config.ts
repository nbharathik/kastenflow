import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { normalizePath } from "vite";
import { defineConfig } from "vitest/config";

import { wasmGuard } from "../scripts/vite-wasm-guard.mjs";
import { benchResults } from "./dev-bench.ts";
import { devCsp } from "./dev-csp.ts";
import { drawioDev } from "./dev-drawio.ts";
import { newFonts } from "./new-fonts.ts";
import { startFiles } from "./start-files.ts";

// Settings follow the Tauri 2 + Vite guide: a fixed dev port the Rust side
// knows about (tauri.conf.json devUrl), and no watching of the Rust sources.
const host = process.env.TAURI_DEV_HOST;

// The main window, the quick capture window's small page, and the presenter's window's page (the view alone, not the app).
const page = (name: string) => normalizePath(fileURLToPath(new URL(name, import.meta.url)));
const pages = { main: page("index.html"), capture: page("capture.html"), presenter: page("presenter.html") };

// The views opened most, with the modules that load as each one opens: together these come in a few files (start-files.ts).
const at = (...names: string[]) => names.map((name) => page(`src/features/${name}.tsx`));
const views = {
  // A journal shows its days as pages, so it needs no files of its own.
  page: at("workspace/page/NotePage"),
  deck: at("slides/DeckView"),
  board: at("boards/canvas/BoardCanvas"),
  home: at("home/Home"),
  // The cards of Home that a person adds.
  cards: at("home/Schedule", "home/ExtraCards", "home/AgentsToday"),
  thumbs: at("home/ThumbCards"),
  inbox: at("inbox/Inbox"),
  calendar: at("calendar/CalendarView"),
  library: at("library/LibraryView"),
  settings: at("workspace/views/settings/SettingsWindow"),
  tasks: at("tasks/TasksView"),
  boards: at("boards/BoardsHome"),
  slides: at("slides/SlidesHome"),
  tags: at("tags/TagDatabase"),
  // Either of the two chats.
  chat: at("chat/MiniChat", "chat/MainChat"),
  panel: at("panel/RightPanel"),
  // The browser preview's vault, so that opening it does not load a view it shares a part with.
  preview: [page("src/features/workspace/preview/connect-preview.ts")],
};
/** KaTeX loads with the first formula; the reader of `$…$` only mentions it. */
const apart = /[\\/]node_modules[\\/]katex[\\/]/;

export default defineConfig({
  // drawioDev serves the real diagram editor to the preview, when it was unpacked into public/drawio, and keeps it out of builds.
  plugins: [wasmGuard(), react(), tailwindcss(), drawioDev(), benchResults(), startFiles(pages, views, apart)],
  clearScreen: false,
  css: { postcss: { plugins: [newFonts] } },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
    // Tauri applies no policy to the dev server's pages; this one does.
    headers: { "Content-Security-Policy": devCsp(1420, host) },
    // Compile the first screen's code as the server starts, before the
    // window asks for it: under `tauri dev` that is minutes early.
    warmup: { clientFiles: ["./src/main.tsx", "./src/shell/AppShell.tsx", "./src/features/workspace/page/NotePage.tsx"] },
    // The browser preview bundles its own samples, the core's starter
    // templates, tags and tour page, and the dev vault's for ?samples=dev.
    fs: { allow: [".", "../fixtures/dev-vault", "../fixtures/preview-vault", "../crates/kasten-core/defaults", "../packages", "../node_modules"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  // The slide engine's WebAssembly sits beside its glue code and is found by
  // URL, so the glue is left as it is.
  optimizeDeps: { exclude: ["@kasten-slides/wasm"] },
  // Crepe draws some of its menus with Vue, whose bundler build asks for
  // these flags. They are Vue's own defaults, set so it stops asking.
  define: {
    __VUE_OPTIONS_API__: "true",
    __VUE_PROD_DEVTOOLS__: "false",
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
  },
  build: {
    // Assets load from disk inside the app, not over a network; the editor
    // chunk (Milkdown, CodeMirror, KaTeX) is large but lazy.
    chunkSizeWarningLimit: 2500,
    // A font stays a file of its own. Vite writes small files into the styles as text, and a window that shows a slide would load them
    // before it could draw, used or not.
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    // dist/.vite/manifest.json lists each entry's chunks, for the first-page size gate.
    manifest: true,
    rollupOptions: { input: pages },
    minify: process.env.TAURI_ENV_DEBUG ? false : undefined,
    sourcemap: Boolean(process.env.TAURI_ENV_DEBUG),
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/dom-shims.ts"],
    // The page-editor round trip mounts a real editor per fixture.
    testTimeout: 60_000,
    // A file may load half of the app before its first test. A busy computer needs more than the usual ten seconds for that.
    hookTimeout: 60_000,
    // Milkdown gives each of its timers a three-second timeout that it never clears. In a test file that ends
    // sooner, the timeout fires after the page is gone and finds no removeEventListener; no test is left for it to
    // touch. Only that error is let through: any other after a file ends still fails the run.
    onUnhandledError: (error) =>
      !(error.message === "removeEventListener is not defined" && (error.stack ?? "").includes("@milkdown/ctx")),
  },
});
