# MCP tools

These are the tools KastenFlow's MCP server offers to agents such as Claude Code, Codex and
the in-app chat (see [Connect AI agents](agents.md#connect-ai-agents)). Every tool goes through
the same rules as the app: locked pages are read-only, large removals wait for your
review, nothing is permanently deleted, and what an agent does can be undone (see [Agent
modes](agents.md)).

The list below was taken from the tools the server registers: **115 tools** for notes, tags,
boards, diagrams, animations, LaTeX, smart pages, Studios and skills, plus the slide deck tools at the end. In the
**Changes?** column, *no* means the tool only looks. When a plugin ([Plugins](plugins.md)) is
off, its tools are not offered: the diagram tools need draw.io, the LaTeX tools need the LaTeX
plugin, and the smart page tools need Smart pages, which is off until you turn it on. An agent
can ask for the current list at any time.

An agent is not sent all of them. It gets the few that most requests need, and finds the rest
when it needs them (see [Few tools first](#few-tools-first)).

- [Few tools first](#few-tools-first)
- [From a terminal](#from-a-terminal)
- [Working with an outside AI](#working-with-an-outside-ai)
- [When the app has to be open](#when-the-app-has-to-be-open)
- [What an AI can read of your selection](#what-an-ai-can-read-of-your-selection)
- [What is hidden from AI](#what-is-hidden-from-ai)
- [Look and read](#look-and-read)
- [Write notes](#write-notes)
- [Edit a page by its blocks](#edit-a-page-by-its-blocks)
- [Projects, tags and structure](#projects-tags-and-structure)
- [Comments, saved searches and references](#comments-saved-searches-and-references)
- [Sessions and undo](#sessions-and-undo)
- [Whiteboards](#whiteboards)
- [Diagrams](#diagrams)
- [LaTeX](#latex)
- [Smart pages](#smart-pages)
- [Studios](#studios)
- [Animations](#animations)
- [Skills, styles and memory](#skills-styles-and-memory)
- [Slide decks](#slide-decks)

## Few tools first

Every tool an AI is sent costs words, time and money at each step, and some AI services refuse
a long list. So an agent is sent 29 tools: enough to find, read, write and tidy notes, and two
that reach the others.

| Tool | Changes? | What it does |
| --- | --- | --- |
| `find_tools` | no | Finds the other tools: by what you want to do ("merge two notes"), by a group's name (`slides`, `boards`, `tables`, `diagrams`, `latex`, `smart`, `projects`, `pages`, `days`, `review`, `notes`), which also says how its tools go together, or by tools' names for their arguments. |
| `use_tool` | yes | Uses any of them, by the same rules as if it had been sent. |

KastenFlow's own chat does the same, and is also sent the tools for what you attached: a slide
brings the slide tools, a whiteboard the board tools. For an AI app that should have the whole
list at once, add `--tools all` to the line that starts the server.

## From a terminal

An agent with only a terminal uses the same tools through the `kastenflow` command (`kasten` for
short), held by the same rules: your agent mode, the limits, locked pages, review and undo.

```sh
kasten tools                       # the groups of tools
kasten tools merge two notes       # the tools for a task, with their arguments
kasten tool append note="Trip plan" markdown="- [ ] Book the ferry"
```

KastenFlow knows coding agents such as Claude Code, Codex, Cursor, Gemini and OpenCode by
themselves, and any other by `KASTEN_AGENT` or `--agent NAME`. One that is known cannot call itself
another. Your own commands (`capture`, `restore`, `accept`…) then follow the agent's rules too, and
the ones that decide for you, such as `accept` and `trust`, are refused. It can make a new vault
only outside of yours. What one agent does in a terminal is one session until it has been quiet for
30 minutes. For you nothing changes. An agent that hides who it is, or changes the files itself, is
not held by this: keep a backup, and set your agent's own permissions with care.

## Working with an outside AI

An outside AI (Claude Desktop, Claude Code, Codex or another client) works in your vault
through these tools and never by editing your files on its own. What to expect:

- **One visit is one session.** Everything it changes in a visit is one session in
  History, and one **Undo** takes the whole session back, keeping edits you made since. A
  coding agent in KastenFlow's chat stays in one session for that chat, message after message and
  after a restart. Undo in the chat takes back all of the chat, also when another model answered
  in it before.
- **It hears what its change did.** After a change to a page it gets back the blocks that are
  new, and is told of a link that leads nowhere, a skipped heading level, an empty section or a
  very long paragraph. A block you changed since it read the page is refused, with
  what it holds now, and an edit never lands on another block with the same words.
- **You decide how much it may do alone.** Ask first holds each change for you,
  Balanced (the usual) lets ordinary changes through and holds bigger or riskier ones, and
  Auto lets it work without asking. Locked pages and LaTeX documents are read-only
  to it, and nothing is ever deleted for good. See [Agent modes](agents.md).
- **What you hide from AI is not there for it.** No tool, resource or error names a hidden
  page, project or deck. See [What is hidden from AI](#what-is-hidden-from-ai).
- **It turns nothing on.** Plugins are yours to switch. The tools of a plugin that is off
  are not offered. For smart pages it can only ask, and nothing turns on until you accept.
- **It runs no program.** KastenFlow never runs Python, TeX or any program because an AI
  asked. An AI that wants a chart makes the PNG on its own side and sends it, with
  `latex_add_asset` for a paper or `add_asset` for a slide. The PDF of a paper is always the
  app's own build.
- **It can ask the app for what only the app can do**, while the app is open (next section).

**Only proposing.** An automation that asks Claude Code or Codex starts the server so that the agent
can write nothing: `kasten-app --mcp --vault ~/Notes --session <id> --propose <id>`. The agent gets
the tools that read and a few that change notes, and each change is put into one set, named by the
last id, that waits for you in the automation. Nothing reaches your notes until you press Apply.
KastenFlow gives both ids itself. `--propose` needs `--session`, and does not go with `--http`,
`--check` or `--setup`.

A visit looks like this. With the LaTeX and draw.io plugins already on, an assistant asked
for a short paper started a document from the article template, took two References from
your bibliography (a new one waited for you to accept it), wrote the paper's sections and
bibliography line into the root file, drew a diagram and kept it as a figure, added a chart
it had plotted itself, cited both References, added a conclusion, had the app build the
paper, kept the PDF in the document's folder, looked at what you had selected, and put the
same chart on a slide. That is about twenty calls and one session, and one **Undo** gave the
starting vault back exactly as it was. KastenFlow's tests run this whole visit against a copy
of the sample vault.

## When the app has to be open

A few tools ask the KastenFlow app to do something only it can: build a LaTeX document
(`latex_build` with `wait`, and `latex_export_pdf`), draw a diagram as a picture
(`diagram_to_latex_figure`, and `diagram_export` with `png`), and say what you have selected
(`get_selection`). The rules:

- **The app must be open on the same vault.** When it is closed the tool says so in one
  sentence, changes nothing, and every tool that only needs the vault keeps working.
- **It waits, then says so.** A build waits up to 90 seconds unless the AI asks for longer
  (300 at most), a picture up to a minute, the selection a few seconds. A slow app gets a
  plain sentence and the request is withdrawn.
- **The two talk through a private folder in the vault's cache** that only you can read. It
  holds short requests and answers, never your notes, and history, backup and git never take
  it in. The app answers only a short, fixed list of requests. A request cannot name a
  program, an address on the internet or a file outside the vault.
- **The app does what its own button would do**, with the same limits (the TeX program's
  sandbox and time limit). What the app then keeps in your vault, a figure or the PDF, goes
  through the same checks and the same agent mode as any change an AI makes, inside the AI's
  session, so it can be undone with the rest.
- **On Ask first, or in a chat that previews its changes,** a kept PDF waits with the other
  changes. A diagram is not drawn for a chat that has changes it has not applied yet, because
  the app would draw the version in the vault.

## What an AI can read of your selection

`get_selection` is the only tool that reads something that is not in your notes: what you
have selected in the app right now.

- **Only when asked.** The app shares your selection after a client asks, and for two
  minutes after the last ask. While it does, the chat panel shows "Shared with a connected
  client". Closing the app stops it at once.
- **Only what you see in the chat's selection chips.** Up to five pieces of text, of at most
  20 KB each, from the page, PDF, slide deck or LaTeX file you are looking at; for a slide,
  the selected elements. If you have set **Selected text** to *never*, nothing is shared.
- **Kept on this computer only,** in a private file in the vault's cache that is deleted when
  sharing stops, when the app closes and when it starts. It is never in your notes, History,
  a backup or git, and KastenFlow sends it nowhere: only the client that asked reads it.
- **When there is nothing to give,** the answer says why in plain words: nothing is
  selected, the selection is out of date (a minute old), or the app is closed.
- A program of your own that can write to your vault's folder could ask for the selection the
  same way; it is as private as the vault's folder on your computer.

## What is hidden from AI

A person can hide a page, a project, a deck, a whiteboard, a diagram or a folder from AI.
Every tool and resource goes through one check, so the same holds for all of them:

- **Looking for it** gives what looking for something that does not exist gives. It is left
  out of searches, lists, backlinks, tasks, history, diffs, digests and exports.
- **A link to it** in a page you may read shows as `[[hidden page 3]]`. Leave it as it is
  when you write the page back: the person's own link is put back in its place. A number
  that is not known any more (the server was started again) is refused, so read the page again.
- **A change to it** is refused in every mode. So is a change that would take it along:
  moving or trashing the page it is inside, renaming a tag it has, or undoing a session
  that changed it.
- **No tool shows it again.** `hidden_from_ai` is a person's to set.

## Look and read

| Tool | Changes? | What it does |
| --- | --- | --- |
| `search` | no | Ranked full-text search with snippets; filters by tag, project, type and date, and `on:`, `created:`, `updated:` and `under:` in the query. Words on boards and in diagrams are found too, after the notes, each with the id of the `node` that says them; `type` `board` or `diagram` keeps to those. |
| `read_note` | no | A note: what it is, its properties and its Markdown, by id, title or path; optionally the notes linking to it. A long page comes in parts, cut at the end of a line, and each says how to get the next; `heading` reads one section. |
| `list_notes` | no | Notes without their text, newest first, filtered by project, tag or type; with `excerpts`, the first words of each. The page that is Home has `home: true`. |
| `find_duplicates` | no | Notes that say the same, or almost, in the vault, in a project or like one note, the most alike first. |
| `query_tag` | no | Rows of a tag's database, filtered and sorted, with each row's parent and sub-page count; formula properties are worked out for today. |
| `get_journal` | no | A day's journal note (today by default); reading never creates it. With `happened`, what happened instead: `day`, `week` (seven days), `review` with a `project` (since its last review, or a week) or a first day (YYYY-MM-DD), up to `date`, or today. It answers what was written, changed, ticked and moved on, pages begun and left, and which agents did what, for the whole vault or one `project`. `by` is `user`, `agent` or `both`; empty lists are left out, each holds 40 at most, and `more` says how many were cut. |
| `get_history` | no | The changes made to a note, newest first, with who made them. |
| `list_tags` | no | Every tag in use with its note count, and the schemas of tags that have one. |
| `list_templates` | no | The vault's templates: name, type, icon, tags and a glimpse of each. |
| `list_trash` | no | Notes in the trash that can come back, newest first; a project is one entry, with counts of what it holds. |
| `list_tasks` | no | The to-dos of the whole vault as the Tasks view lists them, by day too (`overdue`, `today`, `next-7-days`…), with the line and hash `set_task` needs. |
| `list_projects` | no | Every project at a glance: status, health, the newest line under **Updates** on its page (`standing`), next action, review date, open to-dos and counts. |
| `list_setups` | no | The ways a new project can start: built-in setups and the ones you saved. |
| `list_comments` | no | The comments on a page with their ids, authors and whether they are resolved. An answer has `replyTo`, the id of its comment, and is as open as that comment is. |
| `list_collections` | no | The saved searches, with the hash `update_collection` needs. |
| `list_references` | no | The vault's bibliography, filtered by words. |
| `list_highlights` | no | What you marked in PDFs and in pages kept from the web: the words, your comment, the colour and the place, with a link to each. Filtered by words, by one PDF or page, or by colour, 50 at a time. Nothing from the trash is in it. |
| `list_sessions` | no | Sessions of agents that changed the vault, newest first, and whether each was taken back. |
| `activity_digest` | no | What agents did lately, session by session, read from History; your own edits are never in it. |
| `server_status` | no | How the server is doing: version, vault, whether history is on, your session, whether slides can be drawn, what your agent mode lets it do, and what to do about a problem. |
| `get_selection` | no | What you have selected in KastenFlow: up to five pieces of text from a page, a PDF, a slide or a LaTeX file, each with its file, title, heading and place (for a slide, the selected elements). The app must be open; it says plainly when nothing is selected, the selection is out of date or the app is closed. See [What an AI can read of your selection](#what-an-ai-can-read-of-your-selection). |

## Write notes

| Tool | Changes? | What it does |
| --- | --- | --- |
| `capture` | yes | A new card in the inbox from Markdown; its first line becomes the title. A single line is read for its day, `#tags` and `[]` to-do mark. So `Call Ana tomorrow 14:00 #work` becomes a to-do with a day, a time and a tag; `>project` stays words, and a longer text is kept as it is. |
| `create_note` | yes | A new card or page with a body, tags and properties, in a project, the inbox or the library, or under a parent page; optionally from a template. |
| `append` | yes | Adds Markdown to a note, at its end or under a heading. Never removes text. |
| `replace_section` | yes | Replaces the text under one heading, up to the next heading of the same level. Large removals wait for review. |
| `update_props` | yes | Sets properties on a note, validated against its tags' schemas; `null` removes one. |
| `add_tags` | yes | Adds tags to a note. |
| `remove_tags` | yes | Removes tags from a note. |
| `rename_note` | yes | Gives a note a new title; its file and every `[[link]]` to it follow. |
| `move_note` | yes | Moves a note and its sub-pages into a project, or to the library. |
| `journal_append` | yes | Adds Markdown to a day's journal, creating the day if needed. |
| `journal_day` | yes | Opens a day of the journal and makes it from the template if it is not there yet. |
| `duplicate_note` | yes | Makes a copy of a page or card next to it, with its comments. Locked notes are refused. |
| `restore_note` | yes | Brings a note back from the trash, with the sub-pages that went with it; a project's page brings the whole project back. |
| `merge_notes` | yes | Puts one or more notes at the end of another, moves the links to them along, and sends them to the trash, where you can restore them. Comments come along. A link to a heading both pages have goes to the merged page's own section, and a footnote whose number is taken gets the next one; the agent is told of both. |
| `trash_note` | yes | Moves a note and its sub-pages to the trash, where you can restore them. Never deletes. A project's page takes the whole project along, and always waits for review. |
| `set_note_meta` | yes | Changes one setting in a page's header: icon, cover, font, width, text size, `opens` (where it, the pages inside it and its links open) or layout. |
| `apply_template` | yes | Fills an empty page from a template; a page that has text is refused. |
| `set_task` | yes | Ticks or unticks one to-do in a note; a note that changed since is refused. A to-do that repeats ("every monday") gets its next one in the same change. |
| `propose_edit` | yes | Sends a full rewrite of a note's body to your review queue. Agents are told to use it last. |
| `batch` | yes | Up to 100 changes (1 MB) made as one, all or none, with one undo; one refusal refuses all. A batch can make a page together with its animation: a change after the animation shows it as `![words](animation:Its title)`. |

## Edit a page by its blocks

| Tool | Changes? | What it does |
| --- | --- | --- |
| `read_page_blocks` | no | A page as blocks (paragraph, heading, list, todo, table, code, quote, callout, toggle, columns, embed, math and more), each with an id and a hash; `heading` for one section, `whole` for the full text of long blocks. |
| `edit_page` | yes | Changes a page by its blocks in one step: insert, replace, move or delete blocks, tick a task, put blocks in columns, a toggle or a callout, change table cells, add an embed. Blocks that no step names keep every byte. The answer gives the changed blocks, ready for the next change, and warnings. |
| `widget` | yes | Small live blocks in a page ([widgets](widgets.md)): `add` one (at the page's end, under a heading or after a block), `change` a setting or write it whole again, `remove` it, `list` a page's widgets, `help` (every part and setting). Adding or changing needs no read first. One that cannot be drawn is refused with the lines to fix, and nothing is written. `list` and `help` change nothing. |

## Projects, tags and structure

| Tool | Changes? | What it does |
| --- | --- | --- |
| `set_parent` | yes | Puts a page inside another page as a sub-page, or takes it out. |
| `reorder_children` | yes | Sets the order a page's sub-pages are shown in. |
| `split_page` | yes | Makes sub-pages of a page's sections, or moves named blocks to a new page or to the end of another. A link stays in their place; links, comments, footnotes and link definitions go along. |
| `project_outline` | no | A whole project in one call: its state, how it stands, its pages as a tree with their headings, and its boards, decks and diagrams. A long project comes in parts (`from`), or one page with those below it (`page`). |
| `organise_project` | yes | Puts a whole project in order by one plan: merge, move, rename, nest, tag, split, link and more. It always waits, and you tick what you want. Without changes it says what simple rules found. |
| `create_project` | yes | Starts a new project, empty or from a setup. |
| `save_project_setup` | yes | Saves a project as a setup new projects can start from: its pages, and the whiteboards, decks and diagrams the agent names; waits for your review. |
| `set_project_state` | yes | Sets a project's status, health, next action and review days, checked first; a Paused one can have a day it comes back and a reason. `standing` alone proposes how the project stands (On track, At risk or Stuck) with one sentence: a line under **Updates** on its page, which always waits for your review and sets the health too. |
| `update_tag_schema` | yes | Proposes a tag's schema: colour, properties (including formula properties) and views; always waits for review. |
| `rename_tag` | yes | Gives a tag another name in every note and place that has it, or merges it into another tag. Always waits for review. |
| `set_tag_views` | yes | Sets the views a tag's database shows (table, kanban, list, calendar, gallery, timeline). |
| `set_view_order` | yes | Puts the rows of one view in the order you give. |
| `create_template` | yes | Proposes a new template for pages or cards; always waits for review. |
| `update_template` | yes | Proposes a new body for an existing template; always waits for review. |

In an assistant that shows prompts (such as `/` in Claude Code), pick **Organise a project** and
name the project: it reads the project and proposes the plan.

## Comments, saved searches and references

| Tool | Changes? | What it does |
| --- | --- | --- |
| `add_comment` | yes | Adds a comment to a page, signed by the agent. With `reply_to`, the id of a comment from `list_comments`, it answers that one. |
| `resolve_comment` | yes | Resolves a comment with its answers, or opens it again. Comments are never deleted. |
| `create_collection` | yes | Saves a search under a name. |
| `update_collection` | yes | Changes the settings of a saved search; other lines of its file stay as they are. |
| `add_reference` | yes | Adds a reference to the bibliography; waits for review unless you let agents work on their own. |

## Sessions and undo

| Tool | Changes? | What it does |
| --- | --- | --- |
| `undo_session` | yes | Takes back every change of a session, newest first, keeping edits you made since. Refused when it would change something that is locked now. |

## Whiteboards

| Tool | Changes? | What it does |
| --- | --- | --- |
| `list_boards` | no | Every whiteboard with its title, project and number of nodes. |
| `read_board` | no | A whiteboard's nodes and connections. With a `kind` it answers differently: `help` (how to lay a board out), `lint` (overlaps, nodes that cross a section's edge, cut-off words and other things to fix), `preview` (a picture) or `outline` (the board as a list). |
| `create_board` | yes | A new, empty whiteboard in a project or the library. |
| `rename_board` | yes | Gives a whiteboard a new title; its file, links, embeds and cards follow. |
| `move_board` | yes | Moves a whiteboard into a project or the library; what links to it keeps working. |
| `duplicate_board` | yes | Makes a copy of a whiteboard next to it. |
| `add_to_board` | yes | Puts notes on a whiteboard as cards, in a grid, clustered by tag, or at given positions. |
| `connect` | yes | Draws an arrow between two nodes, with an optional label. |
| `group_on_board` | yes | Gathers nodes into a titled section. |
| `board_edit` | yes | Changes a whiteboard with steps: add a sticky, a web link, a section or a shape; reword a sticky, shape, section or link; give a shape another outline; move, resize, remove; take arrows off; restyle; edge style; show a note's card as title or in full; fold a section; line nodes up, space them evenly, lay them out as a grid, columns or tree, make stickies as tall as their words need; lock nodes against assistants (a layout never moves a locked node, or a section that holds one; only you can unlock it). Taking many cards or arrows off at once waits for your review. |

## Diagrams

These need the draw.io plugin.

| Tool | Changes? | What it does |
| --- | --- | --- |
| `list_diagrams` | no | Every diagram with its title, project, pages and whether its picture is up to date. |
| `get_diagram` | no | A diagram's source (draw.io XML). |
| `create_diagram` | yes | A new diagram from XML (blank when left out). |
| `update_diagram` | yes | Replaces a diagram's source; a change that takes many cells out waits for review. |
| `trash_diagram` | yes | Moves a diagram and its picture to the trash; always waits for review. |
| `rename_diagram` | yes | Gives a diagram a new title; links follow. |
| `move_diagram` | yes | Moves a diagram into a project or the library. |
| `duplicate_diagram` | yes | Makes a copy of a diagram next to it. |
| `diagram_describe` | no | A diagram told in words and cells, with free room and lint findings. |
| `diagram_find_shapes` | no | Looks up draw.io shapes by name (AWS, Azure, Kubernetes, flowchart, UML and more). |
| `diagram_lint` | no | Checks a diagram and says what to fix. |
| `diagram_preview` | no | A picture of a diagram as SVG text. |
| `diagram_new` | yes | Makes a diagram from a description, a Mermaid flowchart or a template, laid out. |
| `diagram_edit` | yes | Changes a diagram with typed steps (add, move, resize, restyle, group, layout and more). |
| `diagram_export` | yes | Keeps an SVG picture of a diagram in the vault's assets folder, or with `png` a PNG that the KastenFlow app draws (the app must be open; it says so if not). |

## LaTeX

These need the LaTeX plugin.

| Tool | Changes? | What it does |
| --- | --- | --- |
| `latex_list` | no | Every LaTeX document: folder, root file, engine, and whether it is locked. |
| `latex_read` | no | Reads a source file of a document, with its hash, and lists the other source files. With `around_line` (15 numbered lines each side) or `lines` (such as `40-80`) it gives numbered lines only; the hash is still the whole file's. |
| `latex_edit` | yes | Replaces one piece of text in a source file; refused for a locked document or a changed file. |
| `latex_build` | no | What the last build said: errors and warnings with file and line. With `wait` the KastenFlow app builds the document now and the answer adds the page count, the PDF's size and the time it took (the app must be open; it says so if not; a document's first build waits longer, as it fetches TeX packages). Each error carries what TeX printed where it stopped. The server itself never runs TeX. |
| `latex_create_document` | yes | Starts a document from a template (article, report or beamer) in a project or the library. Waits for review where you want to review changes. |
| `latex_write_file` | yes | Makes a source file or replaces one whole (`.tex`, `.sty`, `.cls`, `.bst`, `.bib`); a replace needs the hash the agent read. |
| `latex_append` | yes | Adds text at the end of a file, or after a piece of it that is there once; line breaks and every other byte stay as they were. |
| `latex_delete_file` | yes | Moves a source file to the trash, where you can put it back. Taking out a document's root file waits for your review. |
| `latex_add_asset` | yes | Keeps a PNG, JPG or PDF picture (sent as base64 or taken from the vault) in the document's `figures` folder and gives the path for `\includegraphics`. The same picture twice is one file; an SVG is kept but flagged; nothing that runs is kept. KastenFlow runs no program to make a chart: the AI makes the PNG itself. A picture is added in every mode (it adds a file and changes none), but not in a chat that previews its changes. |
| `latex_cite` | yes | Writes `\cite{key}` at the end of a paragraph (or of the file's text) and keeps the reference's entry in the document's `references.bib` once. The reference itself is never changed. Waits for review where you want to review changes. |
| `latex_send_page` | yes | Sends a page, or one section of it, to LaTeX as Send to LaTeX does: added to a document's root file, or made into a new document. Waits for review where you want to review changes. |
| `latex_export_pdf` | yes | Asks the app to build the document if it needs it and keeps the PDF in the document's folder, beside the root file, as one change. The PDF is the app's own build, never something the agent sends. Needs the app open. Waits for review where you want to review changes; refused for a locked document. |
| `diagram_to_latex_figure` | yes | Draws a diagram as a PNG (the KastenFlow app draws it, so the app must be open) and keeps it in the document's `figures` folder in one step, giving back the path and a ready `\includegraphics` line with the width asked for. Needs the draw.io and the LaTeX plugins; refused for a locked document. |

## Smart pages

Smart pages are a plugin that is off until you turn it on in Settings → Plugins; a project can
turn them on or off for its own pages. While they are off, the tools below are not offered and
agents get one tool instead, `request_smart_pages`, which only asks you: the request waits in
your list of changes to review, in every mode, and nothing turns on until you accept it.

| Tool | Changes? | What it does |
| --- | --- | --- |
| `request_smart_pages` | yes | Asks you to turn smart pages on (for the vault or one project), with a reason. Listed only while they are off. |
| `smart_create` | yes | Makes a smart page and its files together as one change, with settings you can change without code. With `into` (and `after`, a heading or a text there) it is shown in a page you already have, in the same change: one Undo takes back both. A locked page is refused. |
| `smart_read` | no | A smart page's files with hashes, its settings with the values you chose, the errors it reported and what its queries return now. |
| `smart_edit` | yes | Changes one file with steps (replace a piece of text, or rewrite the file). |
| `smart_write_file` | yes | Writes one whole text file of a smart page. |
| `smart_delete_file` | yes | Takes one file out of a smart page, to the trash. |
| `smart_check` | no | Checks a smart page's files, queries and settings and says what to fix. It runs nothing. |
| `smart_render` | no | Draws a smart page as it looks now, with the text that stood on it and the errors it made (see below). Where it cannot, it says why and describes the page. |

**How `smart_render` draws.** The command-line `kasten-mcp` starts the Chrome, Chromium or Edge
you already have, for that one picture and with an empty profile that is deleted afterwards. The page runs in a
sealed frame with no network: its policy allows none, and the browser itself is started with every
address leading nowhere. It is given only what the agent's own tools can read, and it cannot change
a note. The browser's own sandbox is always on, so nothing is drawn where it cannot start (as root,
for example). A page that never stops is ended after a few seconds and the agent is told so. This
runs the page's code without asking for "Allow to run", which is about running it in KastenFlow.
Nothing is pressed, so buttons are not tried.

## Studios

A Studio is a project whose page an agent writes whole as html, css and js files; KastenFlow shows
it full view and runs it in a sandbox with no network. You choose the kind when you make the
project, and it never changes. The page reads only the notes its `manifest.json` lists, can keep
data of its own and make notes where the manifest says, and runs only after you press "Allow to
run" for exactly that code; a change to the code asks again. One tool, with a `kind`:

| Tool | Changes? | What it does |
| --- | --- | --- |
| `studio` | yes | `help` (the rules, the bridge and the style kit), `create` (a Studio from a starter), `files` (files with hashes, the manifest, what is wrong and the errors the page reported), `read` (one file), `write` (files whole, each against the hash that was read), `manifest` and `lint` (check the work). Nothing is deleted. Waits for review where you want to review changes; refused for a locked project. |

## Animations

A small program in a picture, for a page or a slide ([Animations](animations.md)). One tool, with an `action`:

| Tool | Changes? | What it does |
| --- | --- | --- |
| `animation` | yes | `help` (how to write one, and finished examples), `make` (writes one and puts it on a page or a slide, as one change), `change` (small exact edits, or new code, inputs or words), `look` (its code, mistakes, steps and pictures, or one moment in full). The app runs the program and draws it once you press Allow to run; without that, or while the app is closed, the file is written with a plain picture and waits for you to press Play. |

## Skills, styles and memory

Skills are pages you keep for your AI: how you want things done (a skill), how they should look and
sound (a style) and what it should know about you (memory). They are pages tagged `#skill` with a
Kind, what they are For, a Status and, if you like, a line **When to use**. You add them and switch
them on and off on the [Skills page](agents.md#skills). An agent sees only the ones that are on: one
that is switched off, or in the trash, is not listed and its text is not given.

An agent is told to list them before it writes pages, slides or boards. It can get them in three ways:

- the `skills` tool, below;
- the resource `kasten://skills`, with all their text;
- **MCP prompts**, one for each skill, named by its title (`meeting-notes`), with one optional
  argument, `about`: what to use it on. Claude Code shows them as commands,
  `/mcp__kasten__meeting-notes`. The list follows as you switch skills on and off.

| Tool | Changes? | What it does |
| --- | --- | --- |
| `skills` | yes | `list` (the skills in use; narrow by `skill_kind` and `for`), `read` (one skill's text, by title), `save` (add a skill, or change the one with that title). A skill is an instruction every assistant follows, so every change to a skill page waits for your review in **every** mode, Autonomous too, whichever tool makes it (`append`, `edit_page`, `replace_section`, `update_props`, `set_note_meta`, a tag, a copy, a template with the tag, an undo, or switching one on). A kind or place left out keeps the skill's own. Until you have added a skill, `save` says so and changes nothing. Refused for a locked page. |

## Slide decks

Deck tools come from the Slides engine. They are listed here by name, in the order the
server offers them; each has its own description in the server's list.

- **Look:** `list_decks`, `get_deck`, `get_slide`, `get_outline`, `list_layouts`, `get_theme`,
  `search_assets`, `lint_deck`
- **Make:** `create_deck` (from a Markdown outline), `build_deck` (a whole deck from one checked
  spec: slots, a ready-made design, a table, a chart or a picture, and notes for each slide, written
  as one change), `deck_from_note` (a deck from one of your notes, or from up to 20 of them with
  `notes`: a section slide opens each, and an agent that may not read one of them gets no deck),
  `import_pptx`, and `slides_help` (the order of work). `create_deck` and `build_deck` answer with a small picture of
  every slide when something can draw it (`picture: false` turns it off) and with what the check
  found. The designs are agenda, steps, timeline, comparison, two-by-two, team, quote and key-number
- **Slides:** `add_slide`, `duplicate_slide`, `delete_slides`, `reorder_slides`, `move_slides`,
  `apply_layout`, `apply_theme`, `apply_deck_template`, `edit_theme`, `set_title`, `set_present`,
  `set_page_size`, `set_notes`, `set_notes_bulk`, `set_background`, `set_slide_flags`
- **Text and tables:** `set_text`, `set_rich_text`, `format_paragraphs`, `set_cells`, `clear_cells`,
  `insert_rows`, `delete_rows`, `insert_columns`, `delete_columns`, `merge_cells`,
  `unmerge_cells`, `set_cell_fill`
- **Charts and pictures:** `set_chart_data` (numbers from CSV text, rows or series; columns, stacked
  columns, lines, areas, pies, doughnuts, scatter and combinations; axis titles, number format and
  legend place; a mistake names the field), `place_diagram` (a draw.io diagram of the vault on a
  slide in one call, remembered by the picture; the Diagrams plugin must be on) and
  `replace_asset` (a picture swapped everywhere a deck uses it)
- **Elements:** `add_diagram`, `place_image`, `add_elements`, `update_elements`, `patch_elements`,
  `transform_elements`, `delete_elements`, `reorder_elements`, `group_elements`,
  `ungroup_element`, `duplicate_elements`, `align_elements`, `distribute_elements`,
  `expand_composite`, `replace_all`, `set_logo`
- **Decks made from a page:** `get_deck` says which slides are older than the page they were made
  from, and which of its sections have no slide yet. The assistant brings the untouched ones up to date
  and adds the new ones with one step of `update_elements`, `update_talk_slides`, which reads the page
  itself. It cannot replace a slide you changed or take one out: you decide about those in the editor.
  Of a page that cannot be read it is told only that it has changed or cannot be read
- **Steps and motion:** `set_steps`, `set_slide_steps`, `set_transition`, `set_morph`
- **Files:** `add_asset`, `export` (PowerPoint, or a PNG picture of each slide drawn by the app;
  PDF and HTML are File, Export in the editor), `trash_deck` (always waits for review)
- **Comments and access:** `add_deck_comment`, `list_deck_comments`, `reply_deck_comment` and
  `resolve_deck_comment` (pointing at a slide or an element without changing it), and
  `set_slide_access` (what a slide tells a person who cannot see it: a title it does not draw, and
  the order a screen reader reads its elements in)
- **Pictures of slides:** `render_slide`, `render_grid` and `render_diff` (one slide before and
  after a change, side by side, with what changed outlined). The installed app draws them in its
  own window, so KastenFlow must be open on the vault; the `kasten-mcp` program from the
  command-line download also draws them in Chrome, Chromium or Edge. `render_slide` and
  `render_diff` take proposed `elements` to show a change before it is written, and `lint_deck`
  measures text in the window when it can. The pictures come back as images, in an MCP client
  and in KastenFlow's own chat.
- **Code pictures:** `place_code_picture` (the assistant writes a small JavaScript program; KastenFlow
  runs it in a sandbox in its own window, with no network, no files and no access to the vault except
  the inputs the picture names, and the picture it draws goes on a slide with the program kept inside
  it), `run_code_picture` (run one again, optionally with new code) and `rerun_code_pictures` (run
  every code picture of a deck again when its data changed). KastenFlow must be open on the vault. A
  program an assistant wrote waits for you to press Allow to run, once for each deck; errors come back
  to the assistant with the line of the code.
- **Animations:** the tool `animation` ([above](#animations)) puts one on a slide (the assistant writes a small program that people step through and
  change live, for a slot, a box or in the place of what a slide has, or changes one that is there:
  its program, its words, when it starts and which steps the slide goes through). KastenFlow must be
  open on the vault: its window runs the program once, and the assistant gets the steps, each mistake
  with its line, what to put right and a sheet of small pictures. One that does not run is not placed.
  A program an assistant wrote waits for Allow to run, once for each program. `get_slide` tells which
  pictures are animations, with their title, steps and program. See [Animations](animations.md).
- **Saved scripts:** `deck_script` keeps scripts that build slides, and two short notes (a design
  note and a resume note), as plain files in a folder beside the deck (`talk.scripts/`), so a later
  session can carry on in the same design. It has one `kind` for each job: `list`, `read`, `save`
  (or copy a starter), `edit` (a small patch; the line numbers of one call all mean the script as it was read), `run`, `design_get`, `design_set` and `resume_set`;
  `get_deck` shows the resume note. A script runs in the same sandbox as a code picture (no network,
  no files; it reads only the notes and the `assets/` text files its first lines name), returns
  slides in the form `build_deck` takes, and one run is one undo step: it replaces only the slides
  the script made before and nobody changed, and keeps slides you added or edited by hand. A script
  an assistant wrote waits for Allow to run, and a changed script asks again.

Until the vault has a deck, an outside AI is offered only the tools that start one
(`list_decks`, `create_deck`, `build_deck`, `deck_from_note`, `import_pptx`) and `slides_help`;
the rest are offered once there is a deck. This is about the whole list (`--tools all`); an agent
that is sent the few tools finds the slide tools with `find_tools`.

Taking slides out of decks, or leaving them empty, waits for your review once more than 3
are taken out in ten minutes (a limit you can change). Such limits count what an agent did
in all its sessions together ([How the limits count](agents.md#how-the-limits-count)).
