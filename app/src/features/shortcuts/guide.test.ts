// docs/keys.md is the app's own list of keys, so that the guide never says another key than the app does. After a key has changed:
//
//   pnpm -C app exec vitest run src/features/shortcuts/guide.test.ts -u

import { beforeEach, expect, it } from "vitest";

import { usePlugins } from "../../plugins/registry";
import { terminalContributions } from "../../plugins/terminal";
import { deckKeys } from "../workspace/overlays/ShortcutsHelp";
import { sheetGroups } from "./sheet";
import { useKeys } from "./store";

const HEAD = `# All keys

Press \`?\` anywhere outside a text to see this list in the app, with the keys of the view
in front of you first and a search. On a Mac, Ctrl is ⌘ and Alt is ⌥, and the list in the
app shows them so.

**Change a key** in Settings → Keyboard shortcuts. There you can also turn off the single
letters that do things in lists.

This list is made from the app's own.
`;

/** A cell of a table: a bar would end it, and Markdown reads some keys as signs of its own. */
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("<", "&lt;");
const keys = (text: string) => (text.includes("`") ? `\`\` ${text.replaceAll("|", "\\|")} \`\`` : `\`${text.replaceAll("|", "\\|")}\``);

beforeEach(() => {
  localStorage.clear();
  useKeys.getState().resetAll();
  // The terminal is a plugin that is on from the start; its command has a key.
  usePlugins.setState({ enabled: ["terminal"], loaded: { terminal: terminalContributions } });
});

it("the guide to the keys says what the app says", async () => {
  const { keymap } = useKeys.getState();
  const groups = sheetGroups({ view: "home" }, { keymap, overrides: {}, letters: true, deck: await deckKeys() });
  const text = groups.map(({ title, sections }) => {
    const parts = sections.map((s) => `### ${s.title}\n\n| Keys | What they do |\n| --- | --- |\n${s.rows.map((r) => `| ${keys(r.keys)} | ${cell(r.does)} |`).join("\n")}\n`);
    return `## ${title}\n\n${parts.join("\n")}`;
  });
  expect(groups.flatMap((g) => g.sections.flatMap((s) => s.rows)).filter((row) => /^[a-z-]+$/.test(row.does)), "a command without a name").toEqual([]);
  await expect(`${HEAD}\n${text.join("\n")}`).toMatchFileSnapshot("../../../../docs/keys.md");
});
