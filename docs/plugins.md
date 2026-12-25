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
on in Settings → Browser (**Use the browser**) or in Settings → Plugins. Then **Open browser** in the palette (`Ctrl+K`) opens one.

Its cookies and history are kept apart from KastenFlow's, no page in it can reach your notes, and it only
opens web pages.

### Go somewhere

Type an address or something to search for. `Ctrl+L` puts the cursor in the address box. The **+** beside it, or
`Ctrl+T` while a browser tab is in front, opens another one. The arrow beside the address opens the page in your usual
browser.

Links in your notes go to your usual browser. To open them here, set **Open web links in** in Settings → Browser to
**A KastenFlow browser tab to the right**. `Shift`+click uses the other way. You choose the search engine and your
favourite sites in the same place.

### Keep a page

- **Capture page** and **Capture selection** show what would be kept: a title you can change, the start of the text and where it
  goes. Nothing is written until you press **Save**.
- A capture becomes a note tagged `capture`, in the Inbox or a project. **Send to** changes the place. Sent to a page, it is added as a quote
  with a link to its source.
- If you have kept the page before, you are told so, with **Open** and **Save another snapshot**.
- **Save as paper** reads the page's citation and makes a reference you check first.
- When the tab shows a PDF, **Keep this PDF** puts it in your vault and opens it.

To send pages from Chrome or Edge instead, use the [browser extension](captures.md).

### Good to know

- Some sites, Google among them, may refuse to sign you in inside an embedded browser. Open those in your usual one.
- On macOS and Linux a page gets no camera, microphone, location or notifications, and your clipboard only when you paste.
  On Windows the system asks you before a page gets any of these, and names the site.
- The browser keeps up to four pages open at once. A tab you have not looked at for ten minutes is closed to save memory, and
  loads again when you come back to it.
- A menu or dialog over a web page hides the page for a moment.
- **Clear browsing data** is in Settings → Browser. On a Mac it needs macOS 14 or later.
