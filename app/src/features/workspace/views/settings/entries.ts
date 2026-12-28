// Every setting in the Settings window: its label, the explanation behind its
// ? icon and the words that find it. A row on the page names its entry by id
// (`<Row id="appearance.theme">`) and takes the label and explanation from
// here, so the page and the search cannot drift apart.

import { canReadAloud } from "../../../aloud/local-voices";
import { SHOW_OPTIONS } from "../../../calendar/show";
import { HOME_SECTIONS } from "../../../home/sections";
import type { SettingEntry } from "./index";
import { PARTS, type PartId } from "./places";

type Spec = [id: string, label: string, help?: string, words?: string, extra?: Partial<SettingEntry>];

/** The entries of one part of Settings; its group follows from the part. `card` names the card they sit in when it is not the
 * part's own, and a spec's `extra` may name another card or group. Ids stay as they are wherever a row moves: links name them. */
function make(part: PartId, specs: Spec[], card = PARTS[part].title): SettingEntry[] {
  return specs.map(([id, label, help, words, extra]) => ({ id: `${part}.${id}`, group: PARTS[part].group, label, card, ...(help ? { help } : {}), ...(words ? { words } : {}), ...extra }));
}

const PAGE_OWN = "For every page; a page can pick its own in its ••• menu.";

/** The rows that limit what an agent may change, by their key in the vault's settings. */
export const LIMIT_SPECS: Spec[] = [
  ["limit.max_removed_fraction", "Largest removal", "An edit removing more of a note's text waits for review.", "percent delete"],
  ["limit.max_notes_per_session_10min", "Notes changed in 10 minutes", "Past this, a session's further changes wait for review."],
  ["limit.max_trash_per_session", "Notes trashed per session", "Past this, moving notes to the trash waits for review."],
  ["limit.max_board_nodes_removed", "Cards removed from a board at once", "More than this waits for review.", "whiteboard"],
  ["limit.max_slides_removed", "Slides taken out of decks in 10 minutes", "Removing slides or emptying them; past this a change waits for review, even in a trusted session. A deck moved to the trash always waits.", "presentation"],
  ["limit.max_write_bytes", "Largest single write", "Bigger writes are refused outright.", "size kb"],
  ["limit.max_asset_bytes", "Largest picture an agent may add", "Bigger pictures and files are refused outright.", "image file size mb"],
  ["limit.max_assets_per_session_10min", "Pictures added in 10 minutes", "Past this a session's pictures are refused; a PowerPoint file comes in whole or not at all.", "images files"],
  ["limit.max_asset_bytes_per_session_10min", "Picture data added in 10 minutes", "Past this a session's pictures are refused.", "images files size mb"],
];

export const ENTRIES: SettingEntry[] = [
  ...make(
    "appearance",
    [
      ["theme", "Theme", "Light, dark, or follow your computer.", "dark light mode night colour scheme system"],
      ["accent", "Accent colour", "Buttons, selection and highlights.", "color blue violet green orange pink graphite"],
      ["zoom", "Interface size", "How large everything draws on this display. Each display keeps its own size; Auto picks one from the display's width.", "zoom scale bigger smaller magnify display ctrl percent 100%"],
    ],
  ),
  ...make(
    "appearance",
    [
      ["contrast", "Contrast", "More makes quiet text and thin lines stronger. System follows your computer's setting.", "accessibility high stronger darker grey gray text eyes sight vision see"],
      ["lineSpacing", "Space between lines", "In pages, for longer reading.", "accessibility line height leading spacing reading dyslexia"],
      ["letterSpacing", "Space between letters", "A little more room in and between words in pages.", "accessibility letter word spacing tracking reading dyslexia"],
      ["underline", "Underline links", "Links in pages are then told by more than their colour.", "accessibility link colour blind"],
      ["roomyButtons", "Larger buttons", "Buttons and rows are easier to hit.", "accessibility bigger target size touch motor click roomy"],
    ],
    "Easy to read",
  ),
  ...make("appearance", [["motion", "Motion", "Menus, dialogs and views ease in as they open. System follows your computer's reduce-motion setting. Typing never moves.", "animation animate reduce transitions"]], "Animation"),
  ...make(
    "appearance",
    [
      ["statusBar", "Status bar", "A line at the foot of the window with the number of notes, what changed outside the app, and the backup. Without it a problem still shows, above the page.", "bottom foot bar notes count backup saved hide show"],
      ["oneTab", "Hide the tabs while there is only one", "The row of tabs comes with the second tab, or the second pane.", "tab bar strip calm minimal hide single"],
      ["sidebarDensity", "Sidebar rows", "Compact puts more of them on the screen.", "density spacing tight dense height comfortable compact"],
      ["contentDensity", "Lists, tables and pages", "Compact puts rows and blocks closer together.", "density spacing tight dense height comfortable compact"],
    ],
    "Around the page",
  ),
  ...make(
    "pages",
    [
      ["font", "Font", PAGE_OWN, "typeface serif mono sans reading"],
      ["textSize", "Text size", PAGE_OWN, "font size larger smaller bigger reading"],
      ["pageWidth", "Page width", "How wide page text runs: the usual column, a wider one, or the whole window.", "full width wide normal column margins"],
      ["spellcheck", "Check spelling", "Underline words the spell checker does not know.", "spell typos"],
      ["language", "Language of this vault", "What your pages are written in, for spelling, screen readers and exports. A page can name its own in its menu, and a deck in its Page setup.", "danish english spelling screen reader sprog lang"],
      ["propsFold", "Properties on pages", "Whether a page's properties show under its title or fold into one line. A page you fold or unfold yourself keeps your choice.", "fold unfold collapse hide show tags properties"],
      ["comeBack", "Pages that may belong here", "Under a page, up to three pages that share its telling words and are not linked yet, each with Link and Not this one. Never while you type.", "related similar suggest suggestions connect links come back"],
      ["aloudRate", "Reading aloud, speed", "How fast Read aloud speaks; 1× is the voice's own speed. The voice is one of this computer's, so nothing is sent anywhere.", "read aloud speak voice listen speech tts fast slow accessibility", { when: canReadAloud }],
    ],
  ),
  ...make(
    "pages",
    [
      ["links", "Links and sub-pages", "Where a click on a link or a sub-page opens it. Ctrl, Shift and Alt clicks keep their own ways, and the search (Ctrl+K) opens a page in full.", "open page same tab full page side peek center peek stack right new tab"],
      ["peek", "Pages in views", "A page picked in the calendar, a table, a board of cards or Tasks.", "open peek center side full page beside list"],
      ["sidebar", "Pages in the sidebar", "Where a click on a page in the sidebar opens it.", "open peek center side full page same tab right new tab"],
      ["project", "Project overview", "What Project overview in a project's menu and in the palette opens. Each place has buttons for the others.", "open project home dashboard panel tab side peek full size status progress"],
      ["openButton", "Open button on pages", "A small button to open beside, on pages and links under the pointer.", "hover peek side point show hide"],
      ["right", "Open to the right", "What a page opened to the right does to the pane there.", "side split replace add tab"],
      ["newTabs", "Pages open in new tabs", "What you click opens in its own tab, so the page you are on stays open, Home included.", "open click tabs"],
      ["keepTabs", "Keep recent tabs ready", "The last few tabs you used stay open out of sight, so coming back is instant and keeps your place, caret and the undo of whiteboards, decks, diagrams and code. More uses more memory; Off closes a tab's view when you leave it. Browser tabs are never kept.", "memory speed fast switch tabs cache keep alive background off", { group: "advanced", card: "Speed and memory" }],
    ],
    "How pages open",
  ),
  ...make(
    "pages",
    [
      [
        "smartRun",
        "Smart pages",
        "A smart page has a small app of its own, such as a tracker or a dashboard, that works with your notes under the same rules as an agent. They are a plugin that is off until you turn it on in Plugins, for each vault; a project can turn them on or off for its own pages from its menu. Off, every smart page shows its notes instead, and agents can only ask you to turn them on. A page an agent made waits for your Allow to run either way.",
        "smart interactive app tracker dashboard sandbox frames plugin turn on off stop disable kill switch",
        { only: "desktop" },
      ],
    ],
    "Smart pages",
  ),
  ...make("sidebar", [
    ["cards", "Show quick notes under projects", "Quick notes, and pages kept from the web, stay on their project's home and in the Inbox; turn this on to list them under the project as well.", "cards captures inbox"],
    ["views", "Views and sections", "Turn on what you use every day and drag it into your order. The other views are in All views at the foot of the sidebar; a dot on it says that something waits in one of them.", "pin unpin order arrange navigation more all views sections customize favourites recent folders studios", { jump: true }],
  ]),
  ...make(
    "home",
    HOME_SECTIONS.map((s): Spec => [s.id, s.label, s.hint, "section show hide customize"]),
  ),
  ...make("slides", [
    ["autoLists", "Make lists as you type", "- or 1. at the start of a line begins a list.", "slides deck text bullets numbers autocorrect typing"],
    ["autoLinks", "Make links as you type", "A web address followed by a space becomes a link.", "slides deck text url address autocorrect typing"],
    ["autocorrect", "Replace signs as you type", "-- becomes a dash, ... an ellipsis, (c) \u00a9, -> an arrow and :smile: a face.", "slides deck text symbols emoji correct typing"],
    ["smartQuotes", "Curly quotes", "Straight quotes become curly ones as you type.", "slides deck text quotation marks typography typing"],
  ]),
  ...make("boards", [
    [
      "toolbar",
      "Always show the toolbar",
      "Off, the strip of tools on a board's left edge rests faintly until the pointer comes to it, so it stays out of the way while you work. Every tool is also a key (V, H, D, R, O, L), and every action is in the palette.",
      "tools strip left edge canvas hide",
    ],
    ["minimap", "Show the minimap", "A small map of the board in a corner, for large boards. M turns it on and off on a board.", "overview map corner large"],
    ["doubleClick", "Double-click on empty space makes", "What a double-click on an empty part of a board makes. More, on a board, sets it too.", "card sticky note create empty"],
  ]),
  ...make("ai", [
    ["providers", "Providers", "What answers your chats: Anthropic, OpenAI, OpenRouter, a server on this computer such as Ollama, or your ChatGPT plan, each with the model new chats start with. Keys are kept in this computer's keychain.", "anthropic claude openai gpt openrouter api key model vllm ollama lm studio local server compatible address base url add ai service test remove", { jump: true }],
    [
      "chatgpt",
      "Use your ChatGPT plan",
      "Sign in with your ChatGPT account instead of an API key. Chats, AI writing, brainstorms and suggestions then count against your ChatGPT plan; you set the limit in ChatGPT → Settings → Usage. Image generation and some tools are not available. Your notes go to OpenAI only while this provider is the one chosen.",
      "sign in chatgpt openai subscription plus pro account login",
    ],
  ]),
  ...make(
    "ai",
    [
      ["button", "Show the AI button", "A round button at the lower right of the window that opens the chat over your page. Off, the chat has its button at the top right.", "ai button chat pop-up icon corner hide floating assistant"],
      [
        "form",
        "Open the chat",
        "Over the page: a small window in a corner that leaves the page as it is. At the side: a column beside the page. You can change it in the chat too; in a narrow window it is always over the page.",
        "pop-up popup side dock column floating panel chat size",
      ],
      [
        "selectedText",
        "Selected text",
        "Add automatically: selecting 3 or more characters in a page, PDF, LaTeX document or slide text box puts it on the chat as a chip you can remove. Only with “Add to chat”: nothing is added until you press Add to chat (Ctrl+Alt+L). Never: selections are not offered. Add to chat keeps up to five snippets.",
        "selection snippet quote context highlight automatically chip add to chat ask about",
      ],
      [
        "onSwitch",
        "When I switch pages",
        "Keep this chat and follow the page: one chat whose page chip follows the page in front. Use that page’s chat: each page has its own chat, made when you first write in it; switching tabs switches chats. Start a new chat: every page you open gets a fresh chat.",
        "switch tabs page chat bound per page new chat follow conversation separate",
      ],
      [
        "liveBlocks",
        "Live blocks in answers",
        "A small block you can use, such as a calculator or a checklist, drawn in the answer and ready to add to a page. Automatic: when it helps. Fewer: only when you ask for one. Off: answers are text, and AI makes no blocks.",
        "widget widgets block interactive calculator chart checklist ask for a block",
      ],
      [
        "assistantLinks",
        "Links from the assistant open",
        "Where a page, board or file named in a deck’s assistant opens when you click it. Beside the deck: in the pane to its right, so the deck stays where it is. In a new tab: a tab of its own. In the deck’s tab: replaces the deck there (Back brings it back). Ctrl, Shift and Alt still choose.",
        "slides deck assistant link click open beside new tab here replace pane split",
        { group: "slides", card: "Slides" },
      ],
      ["listSize", "Chats in the list", "How many chats the list keeps. Older ones are archived, not deleted, and stay under Archived in the Chat view. A chat tied to a page, or one that is working, is never archived.", "history archive older chats keep number list size limit"],
      [
        "maxConcurrent",
        "Agents working at once",
        "How many chats may work at the same time. A chat past the limit says “Waiting for another chat to finish” and starts when a place is free; Stop takes it out of the line.",
        "concurrent parallel simultaneous queue waiting agents chats limit memory",
      ],
    ],
    "Chat",
  ),
  ...make(
    "ai",
    [
      ["budgetRounds", "Steps in one go", "How many times the assistant may ask the model, one step after another, before it pauses. A pause keeps everything it has done; Continue lets it go on.", "limit pause continue budget agent chat steps rounds"],
      ["budgetCalls", "Tool calls in one go", "How many times the assistant may use its tools (read, search, change notes) before it pauses and waits for Continue.", "limit pause continue budget agent chat tools calls"],
      ["budgetMinutes", "Minutes in one go", "How long one answer may run before it pauses and waits for Continue.", "limit pause continue budget agent chat time duration"],
    ],
    "Limits of one answer",
  ),
  ...make(
    "ai",
    [
      [
        "report",
        "Connection report",
        "The last requests to your AI providers: how far each got, how it ended, the tries it took and how long. It holds no keys, tokens, prompts or answers, so it can be copied into a message when a chat or a sign-in does not work.",
        "connection errors diagnostics retry requests failed network timeout copy clear troubleshooting",
        { jump: true, group: "advanced", card: "When something does not work" },
      ],
    ],
  ),
  ...make("agents", [
    [
      "mode",
      "How much agents may do",
      "Review everything holds every change for your review. Balanced lets small changes through and holds big or risky ones. Autonomous lets agents work freely for a time you choose; a restore point is saved first, and everything can be undone.",
      "review everything balanced autonomous permission approve trust free hands off unattended",
    ],
    ["modeUntil", "How long Autonomous lasts", "1 hour, 8 hours, or until you turn it off. When the time is up, agents are on Balanced again.", "autonomous time box hour duration expire end", { quiet: true }],
    ["modeProjects", "Projects with a mode of their own", "A project can be stricter or looser than everything else. Agents working in it follow its mode.", "project override per project autonomous review"],
    [
      "cli",
      "Coding agents",
      "Claude Code and OpenCode, if they are installed on this computer. A chat can use one instead of an AI provider: it answers with the program you already signed in to, so its own account, plan and limits apply. KastenFlow keeps no key for them and signs in to nothing; it gives them your notes through its own tools, so changes keep history, review and undo, and it asks you before they do anything else.",
      "claude code opencode cli terminal subscription install sign in login test version coding agent chat program",
      { card: "Coding agents in the chat", only: "desktop" },
    ],
    [
      "connect",
      "Connect an app",
      "One click connects the app to this vault. Claude Code is set up with its own command; for the others, KastenFlow adds its entry to the app's MCP settings file and leaves the rest of the file as it was. The first time, the file as it was is kept beside it.",
      "mcp setup connect one step install claude code desktop cursor vs code vscode codex",
      { card: "Connect an app", only: "desktop" },
    ],
    ["claude", "Connect Claude Code", "Run this once in a terminal.", "mcp command cli claude code", { card: "Connect by hand" }],
    ["config", "Claude Desktop, Cursor and other MCP apps", "Add this to the app's MCP settings (its mcpServers).", "mcp json config cursor", { card: "Connect by hand" }],
    ["url", "Apps that connect by address", "Start the server with the command, then connect to its address with the token as a bearer. It answers this computer only.", "http token bearer server address", { card: "Connect by hand" }],
    ["review", "Changes waiting and past sessions", "Accept or reject proposals; undo a whole session.", "review history proposals undo"],
    ...LIMIT_SPECS.map((spec): Spec => [spec[0], spec[1], spec[2], spec[3], { card: "Review limits" }]),
  ]),
  ...make("calendar", [
    ["weekStart", "Weeks start on", "For every calendar, and for words such as “this week”.", "monday sunday saturday week first day"],
    ...SHOW_OPTIONS.map((o): Spec => [`show.${o.key}`, o.label, o.detail, "show days calendar"]),
    ["feeds", "Subscribed calendars", "Their events show in the Calendar and on Home, read-only. Nothing is written to your notes and nothing is sent back to the calendar.", "google outlook ics ical feed subscribe refresh", { card: "Subscribed calendars", jump: true, only: "desktop" }],
    ["subscribe", "Subscribe to a calendar", "Paste the calendar's address; KastenFlow checks it before keeping it.", "google outlook ics ical webcal url", { card: "Subscribed calendars" }],
    ["reviewReminder", "Weekly review reminder", "A banner on Home once the chosen day has come, until the weekly review is marked done. Off until you switch it on. A review not done is only a date, never an error.", "review weekly reminder banner routine look back", { card: "Reviews" }],
    ["reviewDay", "Reminder day", "The day of the week the banner first shows.", "review weekly weekday monday friday", { card: "Reviews" }],
  ]),
  ...make("browser", [
    ["enabled", "Use the browser", "Adds Browser to All views and the new tab menu, and lets a slide show a web page beside it.", "web internet turn on slides preview"],
    ["engine", "Search engine", "What the address box searches with, when what you type is not an address.", "google duckduckgo bing"],
    ["addEngine", "Add a search engine", "A name and an address with %s where the words go.", "custom url", { jump: true }],
    ["favourites", "Favourite sites", "Shown on the start page of a new browser tab.", "bookmarks start page", { jump: true }],
    ["webLinks", "Open web links in", "For links in your pages, cards and chats. Shift+click uses the other one. A browser tab needs the browser turned on.", "system browser tab"],
    ["clear", "Browsing data", "Cookies, history and cached files of the browser. Your notes and KastenFlow's own data are not touched.", "cookies history cache clear delete"],
    ["signin", "Sites that refuse sign-in", "Some sites, Google among them, may refuse sign-in inside an embedded browser like this one. Open the page in your system browser instead (the arrow beside the address).", "google login"],
  ]),
  ...make("extension", [
    ["enabled", "Let the browser extension reach KastenFlow", "Off until you turn it on.", "chrome edge capture clip turn on"],
    ["port", "Port the extension uses", "KastenFlow listens here on 127.0.0.1. The extension asks for the same port (in its own popup, under Advanced).", "network address"],
    ["pair", "Pair an extension", "Make a code in KastenFlow, then type it into the extension's popup. It works once.", "code connect chrome edge"],
    ["paired", "Paired extensions", "The extensions that can add captures, each with a way to revoke it.", "revoke unpair"],
    ["folder", "Extension folder", "KastenFlow carries the extension's files, kept up to date with each update. In Chrome or Edge, Load unpacked picks this folder.", "files show folder open install unpacked load", { only: "desktop" }],
    ["install", "Put the extension in Chrome or Edge", "Load it unpacked from the folder KastenFlow carries, pin it, then pair.", "install developer mode load unpacked steps", { jump: true }],
  ]),
  ...make("vault", [
    ["location", "Notes live in", "Every page is a Markdown file in this folder.", "folder path directory where"],
    ["import", "Import notes", "From Obsidian, Notion, Logseq, Roam, Evernote and other apps, or a folder of Markdown, as a project you can undo.", "obsidian notion logseq roam evernote bear apple notes heptabase markdown zip migrate bundle"],
    ["export", "Export a project", "A copy of one project as a folder outside the vault: its pages, whiteboards, decks, pictures, PDFs, tags and the works it cites. You see what goes in first. Credentials, history, chats and the trash never do. Import brings it back into any vault.", "bundle share send copy folder package give away", { only: "desktop" }],
    ["switch", "Switch vault", "Open another folder, or make a new vault; the window restarts on it.", "open another folder new vault change", { only: "desktop" }],
    ["copy", "Copy vault settings", "The vault's own settings (AI provider addresses, agent limits, the journal template) as text. Keys are never in it.", "config yaml export json", { only: "desktop", group: "advanced", card: "When something does not work" }],
  ]),
  ...make("safety", [["out", "What leaves this computer", "Everything stays in your vault folder on this computer unless you turn on one of these.", "privacy online cloud network internet send data private offline", { jump: true }]]),
  ...make("history", [
    ["synced", "Vault in a synced folder", "Quit KastenFlow, move the vault folder out of the synced folder, then open the folder from its new place.", "dropbox onedrive google drive icloud synced cloud", { quiet: true }],
    ["history", "History", "Saved changes are recorded in local Git history so you can restore earlier versions.", "git versions restore undo"],
    ["oldText", "Search in old versions", "Search also finds text you removed from a page. Turning it off deletes its index on this computer, never your history.", "find removed deleted lost sentence history earlier"],
    ["check", "Check the vault", "Looks for pages with broken properties, pages that clash with each other, links to missing pages and damaged history.", "verify problems integrity repair"],
    ["health", "Vault health", "How the vault stands: saving and indexing, backup, second versions of a page, what is in no list, proposed changes, broken links and missing pictures, and what drawing and the browser need. Looking changes nothing.", "status problems conflicts copies history damaged unreadable indexing stale failed saved external proposed diagnose repair missing assets", { card: "Vault health", jump: true }],
  ]),
  ...make("backup", [
    ["setup", "GitHub sync", "The repository this vault syncs with, who is signed in and how the last sync went. A guided setup signs in, makes a private repository and syncs for the first time.", "set up backup sync now test connection wizard guide start github repository account status", { card: "GitHub sync", only: "desktop" }],
    ["github", "Back up to GitHub", "Sign in, and KastenFlow makes a private repository in your account for this vault.", "sign in remote repository", { quiet: true }],
    ["remote", "Back up to another git host", "A private git repository on any host, such as GitLab, Gitea or your own server. Nothing on the server is ever overwritten.", "git gitlab gitea server push token url"],
    ["status", "Backup status", "When this vault was last backed up, and a button to back up now.", "push now", { quiet: true }],
    ["latest", "Get latest", "Only brings in what you changed on another computer, and sends nothing. Nothing here is overwritten: where both changed the same lines, the other version is kept as a copy beside the page.", "pull sync another computer restore", { quiet: true }],
    ["token", "Backup token", "A personal access token that can read and write the backup repository. It is checked now and sent to that server only.", "password credentials git", { quiet: true }],
    ["signin", "GitHub sign-in", "The GitHub account KastenFlow signs in with. Signing out forgets it on this computer; revoking takes the access away on GitHub too.", "account sign out revoke access token github", { only: "desktop", quiet: true }],
    ["when", "When to back up", "As I work: about 30 seconds after you pause, and at least once an hour. Every hour: once an hour when something changed. Only when I close or by hand: never by itself.", "sync push delay interval schedule hourly manual automatic", { card: "When it happens", only: "desktop" }],
    ["others", "Changes from other computers", "Automatically joins both computers' changes and overwrites nothing: where both changed the same lines, the other version is kept as a copy beside the page. Ask me tells you first. Only by hand never looks.", "get latest pull fetch sync interval minutes look automatic ask manual conflict", { card: "When it happens", only: "desktop" }],
    ["files", "Backup files", "For Dropbox, Google Drive, OneDrive or a disk: a file of the whole vault in their folder, written daily. Not encrypted.", "folder bundle dropbox drive onedrive disk"],
    ["keep", "Backup files to keep", "How many of this computer's backup files stay in the folder, from 3 to 60. Seven by default.", "retention count folder bundle", { card: "When it happens", only: "desktop" }],
    ["zip", "Plain files beside them", "Also writes a ZIP of the notes, pictures and boards as plain files beside each backup file. It opens on any computer without KastenFlow. The newest 3 are kept. Not encrypted.", "zip plain markdown copy export open without app archive", { card: "When it happens", only: "desktop" }],
    ["safety", "State of the backup", "Whether the backup is private and locked against rewriting, when it was last read back whole, which files were left out and how big the history is.", "private public visibility protection verify size 100 mb skipped", { card: "How safe it is", only: "desktop" }],
    ["trial", "Try the backup", "Restores the backup into a temporary folder, compares every file with this vault and deletes the folder. KastenFlow does it once a month while you do nothing, never on battery or a line you pay for by use.", "test restore works verify compare proof monthly", { card: "How safe it is", only: "desktop" }],
    ["notin", "What is not in the backup", "Saved chats, attachments in chats and this app's settings stay on this computer. Save a chat as a note to keep it in the vault.", "chats attachments settings missing excluded", { card: "How safe it is", only: "desktop" }],
  ]),
  ...make("search", [
    ["provider", "Provider for search", "An OpenAI-compatible one: OpenAI, or a local server such as vLLM or Ollama. Add one under AI providers first.", "embeddings openai vllm ollama", { only: "desktop" }],
    ["model", "Embedding model", "OpenAI's text-embedding-3-small, or the embedding model your server runs.", "embeddings vectors text-embedding", { only: "desktop" }],
    ["vectors", "Prepare your notes", "Lets searching by meaning find each note.", "make stop index embeddings notes", { only: "desktop", quiet: true }],
    ["unavailable", "Search by meaning works in the desktop app", "It asks an embedding model, with a key kept in your system keychain.", "embeddings vectors", { only: "preview" }],
  ]),
  ...make("diagrams", [
    ["editor", "Diagram editor", "A separate download, checked to be exactly the file KastenFlow expects before it is installed. Apache-2.0. It never reaches the network.", "draw.io drawio install remove download flowchart"],
    ["credit", "Licence and credit", "The editor's licence and notices are kept with the installed copy and in the docs.", "drawio licence apache"],
  ]),
  ...make("latex", [
    ["build", "Build while I type", "Builds the document a moment after you stop typing, so the PDF follows your text. Turn it off to build only with Build or Ctrl+Enter.", "tex pdf compile automatic auto-build live preview"],
    ["wait", "Wait after typing", "How long to wait after the last key before a build starts, from 300 to 2000 milliseconds.", "tex pdf compile delay pause seconds ms"],
  ]),
  ...make("terminal", [
    ["fontSize", "Font size", "Text in terminals.", "terminal letters bigger smaller"],
    ["screenReader", "Screen reader mode", "Tells a screen reader each line as it comes.", "terminal accessibility nvda voiceover orca"],
    ["copy", "Agents work in a copy", "Claude Code and Codex start in a copy of your vault. You bring their changes in, or not.", "terminal safe mode sandbox review"],
  ]),
  ...make("terminal", [["files", "In this vault", undefined, "agents.md claude.md rules settings claude code codex remove take out write"]], "Files for agents"),
  ...make(
    "terminal",
    [
      ["rules", "Rules", "The agent is told to change pages only through KastenFlow.", "claude code codex guardrails agents.md"],
      ["limits", "The agent's own limits", "Its settings here turn off changing and deleting files directly.", "claude code codex guardrails permissions hook"],
      ["watch", "KastenFlow watches", "A change made past the tools goes into History under the agent's name, and a page it deleted comes back.", "claude code codex guardrails outside undo"],
      ["github", "GitHub", "A backup there is out of reach of a mistake on this computer.", "branch rule protect force push ruleset"],
    ],
    "What protects your vault",
  ),
  ...make("templates", [
    ["count", "Templates", "Pages in the templates folder; {{title}}, {{date}}, {{time}}, {{weekday}}, {{week}}, {{month}} and {{year}} are filled in.", "gallery browse placeholders"],
    ["journal", "Journal days start from", "The template each new day's page is made from; days already written keep theirs.", "daily diary"],
    ["kits", "Starter kits", "A daily planner, a second brain, a Zettelkasten, Getting Things Done, student or research: pages, templates and tag databases in one step that Undo takes back.", "gtd planner zettelkasten para"],
    ["missing", "New starter templates", "Starter templates a newer KastenFlow added since this vault was made.", "add", { quiet: true }],
  ]),
  ...make("plugins", [["list", "Plugins", "Extra tools you can switch on, such as diagrams, LaTeX, smart pages and the browser. Some download a program the first time.", "extensions add-ons extras tools diagrams drawio latex smart pages browser download"]]),
  ...make("desktop", [
    ["keepRunning", "Keep running when the window closes", "KastenFlow stays in the tray, so quick notes and backups carry on. Quit from the tray icon.", "tray background close", { only: "desktop" }],
    ["capture", "Quick note from any app", "A small box over any app: type, Tab to choose where it goes, Enter to save.", "shortcut global key hotkey quick capture thought card", { only: "desktop" }],
    ["notifications", "Notifications", "Only while KastenFlow is in the background: when a backup starts failing, a new version is ready, or a chat finished, paused or failed. Never a note's or an answer's words.", "alerts", { only: "desktop" }],
    ["reminders", "Remind me of to-dos with an hour", "A quiet notice when a to-do such as “Call Anna @2026-12-28 14:00” is due, also with the window closed to the tray. What came due while the computer slept is said once.", "reminder alarm due time task", { only: "desktop" }],
    ["remindBefore", "When to remind me", "At the to-do's time, or some minutes before it.", "reminder minutes before early lead", { only: "desktop" }],
    ["remindNames", "Show the to-do's name", "Off, a reminder only says that a to-do is due. On, its words show in the system's notices, where others may see them.", "reminder privacy text words", { only: "desktop" }],
    ["about", "Quick note and the tray", "Write a note from any app with a shortcut, keep KastenFlow in the tray and hear when a backup fails: these come with the desktop app.", "tray quick capture", { only: "preview" }],
  ]),
  ...make("shortcuts", [
    ["sheet", "All shortcuts on one sheet", "Every key on one page, to read.", "list cheat sheet help"],
    ["letters", "Single-letter keys", "G and then a letter goes to a view, and ? lists every key. In a list, J and K move, X picks, C makes a new one, and S, D, M and T act on it. Off, letters jump to a name instead; the arrows, Enter, Space and Esc always work.", "one letter vim j k x c list keyboard typing accidental go to view"],
    ["tips", "Name the key of what I click", "After the fifth time you do something with the mouse that has a key, one line names it: once for each, one a day at most. The counts stay on this computer.", "hint tip learn teach mouse key shortcut"],
    ["editor", "Change a command's keys", "Click a key to change it. Keys need Ctrl, ⌘ or Alt, so typing never runs a command. Backspace removes a key and Escape cancels.", "keys keyboard shortcuts bindings hotkeys rebind record reset command", { jump: true }],
  ]),
  ...make("about", [
    ["news", "What’s new", "What changed in the version you have.", "release notes changes changelog latest features help", { only: "desktop" }],
    ["tour", "Take the tour", "A page that shows the first steps, each to try in place.", "help learn start begin guide introduction welcome"],
    ["version", "Version", "The version, and the licence: MIT.", "version build core mit"],
    ["updates", "Updates", "See whether a newer KastenFlow is out.", "check new version release upgrade"],
    ["autoCheck", "Check for new versions", "Once a day, and when KastenFlow starts, asks GitHub for the latest release. Off until you turn it on.", "automatic daily update github"],
    ["autoDownload", "Download new versions automatically", "A new version the check finds downloads in the background. It installs only when you choose Restart to update.", "automatic install background update", { quiet: true }],
    ["licences", "Open-source licences", "The libraries KastenFlow is built on, and their licences.", "third party notices credits"],
  ]),
];
