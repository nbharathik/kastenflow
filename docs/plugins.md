# Plugins

Plugins are extra tools you can switch on or off. Five come with KastenFlow:

| Plugin | What it adds | At first | Applies to |
| --- | --- | --- | --- |
| **Diagrams** | Flowcharts, architecture drawings and sketches, in the draw.io editor | On | This vault |
| **LaTeX** | LaTeX documents with a PDF beside them ([LaTeX](latex.md)) | Off | This vault |
| **Smart pages** | Pages with a small app of their own, such as a tracker or a dashboard ([Smart pages](smart-pages.md)) | Off | This vault |
| **Browser** | Web pages in a tab, and beside a slide ([below](#the-browser-tab)) | Off | This computer |
| **Terminal** | Claude Code, Codex or a shell beside your notes ([AI agents](agents.md#claude-code-and-codex-in-kastenflow)) | On | This computer |

- [Turn a plugin on or off](#turn-a-plugin-on-or-off)
- [Turning a plugin off never hides your files](#turning-a-plugin-off-never-hides-your-files)
- [The browser tab](#the-browser-tab)

## Turn a plugin on or off

Open Settings → Plugins and flip the switch. Or press `Ctrl+K` and type "Turn on" or "Turn off" and the plugin's name.

A plugin for *this vault* is on or off for that vault only. One for *this computer* does not change your other computers.
A project can also have its own choice for smart pages: **Smart pages** in the project's ••• menu.

Diagrams and LaTeX need a program that is not part of KastenFlow. It is downloaded once, checked, and kept in
KastenFlow's own data folder, never in your vault. If the plugin says *Needs download*, press **Download**; if a download failed,
**Retry**. **Remove download** deletes only KastenFlow's copy of the program.

## Turning a plugin off never hides your files

Your files are plain files in the vault. Switching a plugin off takes away its buttons, menu items and commands, and
nothing else.

- A diagram is still listed and still shows its picture in pages. When you open it, a short page offers **Turn on draw.io**.
- LaTeX documents stay in their folder as they are.
- Agents are no longer offered the tools of that plugin. Agents never switch a plugin themselves. For smart pages they can ask
  you to, and the request waits in your list of changes to review, in every mode, until you accept it.

## The browser tab

The browser opens web pages in a tab inside KastenFlow, so you can read beside your notes and keep what matters. Turn it
on in Settings → Browser (**Use the browser**) or in Settings → Plugins. Then **Open browser** in the palette (`Ctrl+K`) opens
one. How to go somewhere and keep a page is in [Browse inside KastenFlow](captures.md#browse-inside-kastenflow).
