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

type Loader = ConstructorParameters<typeof CodeMirrorBlock>[3];

export type CodeBlockView = Pick<CodeMirrorBlock, "dom" | "update" | "selectNode" | "deselectNode" | "setSelection" | "destroy">;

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

export async function makeCodeEditor(): Promise<CodeEditor> {
  const config = await crepesOwn();
  const loader = loaderOf(config.languages);
  return {
    languages: config.languages,
    open: (node, view, getPos) =>
      new CodeMirrorBlock(node, view, getPos, loader, {
        ...config,
        // The colours come from the tokens, so they follow the theme.
        extensions: [...config.extensions, codemirrorTheme(), codeColours, ...codeKeys(() => view)],
      }),
  };
}
