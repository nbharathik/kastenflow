// The code editor inside a block of code (CodeMirror), with its keys, its
// colours and the languages it knows. All of it loads with the first block of
// code (code-view.ts); a language loads by itself when a block is written in
// it.

import type { LanguageDescription } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { Crepe } from "@milkdown/crepe";
import { codeBlockConfig, CodeMirrorBlock, type CodeBlockConfig } from "@milkdown/kit/component/code-block";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { codemirrorTheme } from "../../../../ui/codemirror-theme";
import { codeColours } from "./code-colours";
import { codeKeys } from "./code-keys";
import { codeMarks } from "./code-marks";
import type { CodeMatch } from "../find/find";

type Loader = ConstructorParameters<typeof CodeMirrorBlock>[3];

export type CodeBlockView = Pick<CodeMirrorBlock, "dom" | "update" | "selectNode" | "deselectNode" | "setSelection" | "destroy"> & {
  /** Marks what the find bar found in it. */
  mark(matches: readonly CodeMatch[]): void;
  /** Where a place in its text is on the screen, drawn or not. */
  place(at: number): { top: number; bottom: number } | null;
};

export interface CodeEditor {
  languages: readonly LanguageDescription[];
  /** The code editor of one block. */
  open(node: Node, view: EditorView, getPos: () => number | undefined): CodeBlockView;
}

/** What Crepe gives its blocks of code: the languages, the plain keys and the icons. Only a Crepe tells, so one is asked and let go. */
async function crepesOwn(): Promise<CodeBlockConfig> {
  const all = Object.fromEntries(Object.values(Crepe.Feature).map((feature) => [feature, feature === Crepe.Feature.CodeMirror]));
  // Kasten's theme is added below; an empty one keeps Crepe's dark colours out.
  const none = false as unknown as Extension;
  const crepe = new Crepe({ root: document.createElement("div"), features: all, featureConfigs: { [Crepe.Feature.CodeMirror]: { theme: none } } });
  await crepe.create();
  const config = crepe.editor.ctx.get(codeBlockConfig.key);
  await crepe.destroy();
  return config;
}

/** A language by any of its names, loaded when it is first asked for. */
function loaderOf(languages: readonly LanguageDescription[]): Loader {
  const byName = new Map(languages.flatMap((language) => language.alias.map((alias) => [alias, language] as const)));
  const loader: Pick<Loader, "getAll" | "load"> = {
    getAll: () => languages.map(({ name, alias }) => ({ name, alias })),
    load: async (name) => {
      const language = byName.get(name.toLowerCase());
      return language && (language.support ?? language.load());
    },
  };
  return loader as Loader;
}

/** Where a place in plain text is on the screen. */
function placeInText(element: Element | null, at: number): { top: number; bottom: number } | null {
  const text = element?.firstChild;
  if (!(text instanceof Text) || at > text.length) return null;
  const range = document.createRange();
  range.setStart(text, at);
  return range.getBoundingClientRect();
}

export async function makeCodeEditor(): Promise<CodeEditor> {
  const config = await crepesOwn();
  const loader = loaderOf(config.languages);
  return {
    languages: config.languages,
    open: (node, view, getPos) => {
      const marks = codeMarks();
      const block = new CodeMirrorBlock(node, view, getPos, loader, {
        ...config,
        // The colours come from the tokens, so they follow the theme.
        extensions: [...config.extensions, codemirrorTheme(), codeColours, marks.extension, ...codeKeys(() => view)],
      });
      // It has an editor only while it is near what is in sight, and plain text else.
      const code = () => (block.cm?.dom.isConnected ? block.cm : undefined);
      return Object.assign(block, {
        mark: (matches: readonly CodeMatch[]) => marks.show(matches, code()),
        place(at: number) {
          const editor = code();
          if (!editor) return placeInText(block.dom.querySelector("code"), at);
          const line = editor.lineBlockAt(Math.min(at, editor.state.doc.length));
          return { top: editor.documentTop + line.top, bottom: editor.documentTop + line.bottom };
        },
      });
    },
  };
}
