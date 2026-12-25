// "Ask AI" on selected text: the few things asked most, a skill, or a
// question of one's own. Each goes to the chat with the text, and its answer
// comes there. The chat's code loads when something is picked.

import type { EditorView } from "@milkdown/kit/prose/view";

import type { Ask, SkillChoice } from "../../../chat/asked/ask";
import type { AiAction } from "../../../chat/types";
import { inOwnWindow } from "../../../workspace/own-window";
import { openAi } from "./ai";
import { closesWith } from "../ui/close-with-editor";
import { Popover, type MenuItem, type MenuSection } from "../ui/popover";
import { actionCatalog, askAboutSelection, runnable } from "./ask-here";

/** The skills read last, so that the menu opens with them; they are read again each time. */
let skills: readonly SkillChoice[] = [];
/** The AI actions that work on a text, read with them. */
let actions: readonly AiAction[] = [];

const LANGUAGES = ["English", "German", "French", "Spanish", "Italian", "Portuguese", "Hindi", "Tamil", "Chinese", "Japanese"];
const LANGUAGE_KEY = "kasten.chat.translate";

/** The languages, the one used last first. */
function languages(): string[] {
  let last: string | null = null;
  try {
    last = localStorage.getItem(LANGUAGE_KEY);
  } catch {
    // The usual order then.
  }
  return last && LANGUAGES.includes(last) ? [last, ...LANGUAGES.filter((one) => one !== last)] : LANGUAGES;
}

function keepLanguage(language: string): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // A convenience: the usual order stays.
  }
}

function sections(run: (ask: Ask) => void): MenuSection[] {
  const item = (key: string, label: string, icon: string, ask: Ask): MenuItem => ({ key, label, icon, onPick: () => run(ask) });
  return [
    {
      items: [
        item("shorter", "Make it shorter", "icon:shrink", { kind: "shorter" }),
        item("clearer", "Make it clearer", "icon:edit", { kind: "clearer" }),
        item("fix", "Fix spelling and grammar", "icon:check", { kind: "fix" }),
        item("list", "Turn into a list", "icon:list", { kind: "list" }),
        {
          key: "translate",
          label: "Translate to…",
          icon: "icon:globe",
          submenu: () => [
            {
              items: languages().map((language) => ({
                key: language,
                label: language,
                onPick: () => {
                  keepLanguage(language);
                  run({ kind: "translate", language });
                },
              })),
            },
          ],
        },
      ],
    },
    {
      items: [item("explain", "Explain", "icon:bulb", { kind: "explain" }), item("related", "Find related notes", "icon:search", { kind: "related" })],
    },
    {
      items: [
        ...(actions.length ? [{ key: "action", label: "AI actions", icon: "icon:sparkle", submenu: () => [{ items: actions.map((action) => ({ key: action.slug, label: action.title, onPick: () => run({ kind: "action", action }) })) }] } satisfies MenuItem] : []),
        ...(skills.length ? [{ key: "skill", label: "Use a skill", icon: "icon:wand", submenu: () => [{ items: skills.map((skill) => ({ key: skill.path, label: skill.title, description: skill.hint, onPick: () => run({ kind: "skill", skill }) })) }] } satisfies MenuItem] : []),
        item("own", "Ask something else…", "icon:sparkle", { kind: "own" }),
      ],
    },
  ];
}

/** Opens the menu for the selection: at the toolbar's button, or at a point. */
export function openAskMenu(view: EditorView, at?: { x: number; y: number }): void {
  if (view.state.selection.empty) return;
  const button = view.dom.parentElement?.querySelector<HTMLElement>('[data-toolbar-item="kasten-ai"]');
  // A page in a window of its own has no chat: the panel there has these to press itself.
  if (inOwnWindow) return void openAi(view, "ask");
  const run = (ask: Ask) => void askAboutSelection(view, ask);
  const menu = closesWith(
    view,
    new Popover(sections(run), {
      anchor: () => (at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : (button ?? view.dom).getBoundingClientRect()),
      ownKeys: true,
      label: "Ask AI",
    }),
  );
  const first = menu.selected;
  void import("../../../chat/asked/ask")
    .then((m) => Promise.all([m.skillChoices(), actionCatalog()]))
    .then(([found, catalog]) => {
      // Explain has a row of its own.
      const offered = catalog.actions.filter((one) => one.slug !== "explain" && runnable(one, { selection: true, project: false }));
      const same = JSON.stringify([found, offered]) === JSON.stringify([skills, actions]);
      skills = found;
      actions = offered;
      // Nobody has moved in the menu yet; once somebody has, it stays as it is and the next one has them.
      if (!same && menu.isOpen && menu.selected === first) menu.setSections(sections(run));
    });
}
