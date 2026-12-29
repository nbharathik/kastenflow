// The CodeMirror theme for Crepe's code blocks and the LaTeX editor. It uses
// the colour tokens, so it follows the light or dark theme by itself.

import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

import { codeThemeSpec } from "./codemirror-spec";

/** The two themes, each made once: every theme made adds its rules to the page for good. */
const made = new Map<boolean, Extension>();

/** The extension to pass as a CodeMirror editor's `theme`. */
export function codemirrorTheme(): Extension {
  const dark = typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "dark";
  const theme = made.get(dark) ?? EditorView.theme(codeThemeSpec(), { dark });
  made.set(dark, theme);
  return theme;
}
