# The KastenFlow vault format

Format 1. A vault is one folder you pick, anywhere on your disk. Everything in it is a plain file: Markdown, YAML and JSON, readable by any editor and by other apps. A vault is plain Markdown plus a `.kasten/` folder and its git history. Backup copies the vault to a remote you choose, such as a private GitHub repository. Saved chats and app settings are not part of the vault: they are kept in the app's own data on each computer, which also remembers the vaults you opened and the backup remote you confirmed for each. API keys stay in the OS keychain.

This page describes KastenFlow's own layout. KastenFlow also opens other folders of Markdown, such as an Obsidian vault, as they are (see [Other folders](#other-folders)).

## What makes a folder a KastenFlow vault

KastenFlow keeps its own files in a folder named `.kasten/`, inside the vault.

The file `.kasten/config.yaml`:

```yaml
name: My notes
format: 1
git:
  remote: null
  push_delay_seconds: 30
  push_interval_minutes: 60
guardrails:
  max_removed_fraction: 0.4
  max_notes_per_session_10min: 25
  max_trash_per_session: 5
  max_board_nodes_removed: 10
  max_slides_removed: 3
  max_write_bytes: 204800
  max_asset_bytes: 10485760
  max_assets_per_session_10min: 30
  max_asset_bytes_per_session_10min: 52428800
ai:
  providers: []
```

- `name` is the vault's name, shown in the app and in backup file names.
- `format` says which version of this document the files follow. KastenFlow does not open a vault with a newer format than it knows. It gives the reason and changes nothing, so an older app cannot damage a newer vault. A config without `format` is format 1.
- A config that is damaged (a slip while editing it by hand, say) does not keep the vault from opening. The last version in the vault's history that reads is in force until the file is fixed. When there is none, the usual settings are, with agents asking before every change. The app says so. A setting changed in the app then goes to a new `config.yaml`, and the damaged one is kept beside it as `config.unreadable.yaml`. A file that is empty, or gone where the history holds settings, counts as damaged too: that is what a program that stopped while writing it leaves. To go back to the usual settings, take the keys out and leave a line in the file, such as `# the usual settings`.
- `git.remote` is the backup remote's address (`https://`, SSH or a folder), or `null` for none. It holds no password: tokens stay in the OS keychain. KastenFlow pushes to it only once it is confirmed on each computer, `git.push_delay_seconds` after the last change and at least every `git.push_interval_minutes` while there is something to push. Backup files to a folder are set on each computer, not here.
- `guardrails` are the limits on AI agents, the same in the app, the chat and MCP. What an agent did lately is counted by the name it gives itself, in all its sessions together: a new connection, a restart or a second copy of it running goes on with the same count, which is kept in `.kasten/cache/`. All agents that connect to the vault share twice each limit, whatever they call themselves. The app's own chat, smart pages and Studios count session by session. What you accept in the review is not counted, and what a session did while you trusted it or let it work on its own is not held against the agent's other sessions:
  - `max_removed_fraction`: an edit that removes more than this share of a note's text waits for review as a proposal. What agents took out of the same note, LaTeX source or diagram in the ten minutes before is added to it, back to the last change a person made or accepted, as far as the vault's history tells;
  - `max_notes_per_session_10min`: notes (and slide decks) an agent may change in ten minutes before its writes wait for review;
  - `max_trash_per_session`: notes one session may move to the trash, and an agent in all its sessions within an hour, before the rest wait for review;
  - `max_board_nodes_removed`: cards and arrows an agent may take off boards in ten minutes before its change waits for review;
  - `max_slides_removed`: slides an agent may take out of decks in ten minutes before its change waits for review. A slide is taken out when it is removed and when it is left with nothing on it (no elements, or only empty text boxes); a change that replaces the whole deck counts every slide it does not leave as it was. A trusted session is held to this too, and moving a whole deck to the trash always waits;
  - `max_write_bytes`: the largest single write; a larger one is refused. For a deck it is what the agent sent, not the size of the deck;
  - `max_asset_bytes`: the largest picture or file (a PowerPoint export, say) one agent write may add to `assets/`; a larger one is refused;
  - `max_assets_per_session_10min`: pictures and files an agent may add to `assets/` in ten minutes; past this they are refused. The same bytes as a file already there are that file, and are not counted;
  - `max_asset_bytes_per_session_10min`: bytes of pictures and files an agent may add in ten minutes; past this they are refused. A PowerPoint file comes in as one change with its pictures, and one that meets a limit comes in not at all.
- `ai.providers` are the chat's AI providers, each with a `name`, a `kind` (`anthropic`, `openai` for any OpenAI-compatible server, or `chatgpt` for the person's ChatGPT plan), a `base_url` and a `model`. The key for each is in the OS keychain under its name, tied to that address. A `chatgpt` provider has no `base_url` and no key: its requests always go to OpenAI, whatever a vault's settings say, and the sign-in (only a refresh token, never the vault) is kept in the OS keychain for that computer.
- `ai.embeddings` (optional) is the `provider` and `model` that search by meaning uses, once chosen.
- `journal_template` (optional) names the template in `templates/` new journal days start from, such as `daily-planner`; without it, or when that template is gone, days start from `templates/journal.md`.
- `plugins` says which [plugins](plugins.md) are on in this vault: `diagrams: true | false` (on unless turned off) and `latex: true | false` (off unless turned on). The Browser plugin is a setting of each computer, not of the vault.
- `agents` says how much agents may do without asking ([Agent modes](agents.md)):

  ```yaml
  agents:
    mode: balanced            # review, balanced (default) or autonomous
    until: 2026-12-01T18:00:00Z   # optional; autonomous ends then and agents are balanced again
    projects:
      thesis: {mode: review}  # a project folder's own mode
    hidden:                   # hidden from AI; a page keeps this in its own frontmatter
      library/salary.deck: true
      journal: true           # a folder, with everything in it
  ```

  Only a person changes it. An `until` in the past never loosens a mode: a mode of `review` stays.
- `backup` tunes how changes from other computers are brought in:

  ```yaml
  backup:
    get_latest: auto          # auto (default), ask or manual
    fetch_interval: 15        # minutes between looks at the backup; 0 turns looking off
    keep_files: 7             # backup files kept in a folder, 3 to 60
    plain_zip: false          # also a ZIP of the plain files beside each backup file
  ```
- Missing keys take their defaults. Unknown keys are ignored when read and are kept, with comments and their order, when KastenFlow saves the file. Settings of the chat panel (how many chats the list keeps, how many may work at once) are not in this file: they belong to each computer.

## Layout

```
My notes/
  inbox/                         quick notes, one file each
    web/                         what the web viewer sent, see Captures from the web viewer
  journal/2026/2026-09-25.md     one page per day, made when you write in it
  projects/
    photo-organiser/
      _project.md                the project's page: overview and home
      pages/                     long notes; subfolders allowed
      cards/                     short notes
      boards/brainstorm.canvas   whiteboards
      decks/talk.deck            slide decks
      diagrams/flow.drawio       diagrams, each with flow.drawio.svg beside it
      latex/paper/               a LaTeX document: main.tex, other sources, kasten-latex.yaml
      pages/tracker.md           a smart page (layout: smart) ...
      pages/tracker.smart/       ... and its code: smart.yaml, index.html and more
  library/                       pages, decks, diagrams and LaTeX documents that belong to no project
  sources/                       PDFs and their highlight files
  chats/                         saved chats
  templates/                     page templates (placeholders below)
    ai/                          AI actions: Markdown prompts the chat and the editor run
    setups/                      project setups you saved (see Saved setups)
    smart/                       smart page templates you saved
  automations/                   what happens by itself, one file each (see Automations)
  tags/                          one YAML schema per tag
  views/                         one YAML file per saved collection (a saved search)
  assets/                        pasted and dropped images and files, and animations (name.animation.svg)
  .trash/                        deleted notes, under their old paths
  .git/                          history of every change
  .kasten/
    config.yaml                  as above
    backup-skip.yaml             files left out of the backup because they are over 100 MB
    proposals/                   agent edits waiting for review, JSON
    imports/                     what each import brought in (see Imports)
    published.json               what is on the web (see Published pages)
    cache/                       index, search vectors, backup state (safe to delete)
    write.lock                   held while one program writes
  .git-damaged-<time>/           a damaged history that was set aside, if there ever was one
  .gitignore                     ignores .kasten/cache/, write.lock and what is only for this computer; a line of your own keeps
                                 a page out of history and the backup, unless history has it already, and Health names it
```

A project is one folder: its page, its pages and cards, and its boards stay together, so it can be moved, shared or archived whole.

A template in `templates/` fills these placeholders when a page starts from it: `{{title}}`, `{{project}}`, `{{date}}` (`2026-09-28`), `{{time}}` (`14:05`, the person's own time), `{{weekday}}` (`Monday`), `{{week}}` (`2026-W40`, the ISO week), `{{month}}` (`September`) and `{{year}}`. A page made without a time given, as from the command line, gets the time on this computer's clock. `templates/journal.md` starts each journal day.

`templates/macros.tex` holds your own maths commands, one `\newcommand` on a line, for every page, slide and LaTeX document ([LaTeX documents](latex.md#your-own-maths-commands)). It is left out of the list of templates, and an agent cannot change it.

A file in `templates/ai/` is an **AI action**, not a page template: Markdown whose frontmatter has `type: ai-action`, a `title`, an `icon`, `needs` and `optional` (what the action reads: `selection`, `page`, `nearby`, `sources`, `pdf`, `highlights`, `project` or `journal`), `writes` (`none`, `insert` or `propose`), `where` (`editor`, `chat`, `pdf`) and `version`, and whose body is the instruction. `fields` may name what changes each time, such as `fields: [Topic]`: the body marks each with `{{Topic}}`, and the app asks for it before the action runs. Braces that `fields` does not name are plain words. **Save as action** in the chat writes such a file, numbered when its name is taken (`quiz-me-2.md`). KastenFlow ships five; a file named like one of them (`Compare sources.md` is `compare-sources`) replaces it, and any other is added. They are left out of lists, search, backlinks, the graph and the template gallery, and an agent can only propose changes to them.

## Notes

Every card, page, journal day, highlight and chat is a Markdown file with YAML frontmatter:

```markdown
---
id: 01J8Z3K6Q2M4X7V9B1C5D8E0F2
title: Duplicate score for photos
type: card
created: 2026-09-23T10:14:00+02:00
updated: 2026-09-23T10:20:00+02:00
tags: [idea, paper]
props:
  status: Exploring
  deadline: 2026-10-15
parent: null
icon: bulb
---
Use a perceptual hash to score how alike two photos are.

See [[Photo organiser roadmap]] and ![[Duplicate score sketch]].
```

| Key | Meaning |
|---|---|
| `id` | A ULID made once and never changed. Links to a note's id (sub-pages, relations) survive renames. |
| `title` | The note's name. The file name is a slug of it; a rename moves the file and rewrites every link to it in one change: `[[links]]`, and the address in Markdown links by path (`[text](../folder/page.md)`). A move keeps them right too, those in the moved page as well. |
| `type` | `card`, `page`, `journal`, `project`, `highlight` or `chat`. Without it, the folder decides: `inbox/` and `projects/*/cards/` hold cards, `journal/` days, `_project.md` a project, the rest pages. A card and a page differ only here. |
| `created`, `updated` | When the note was made and last changed. |
| `tags` | Tag names; a tag with a schema in `tags/` gives the note properties. |
| `props` | Property values, kept in the note itself so it stays whole on its own. |
| `parent` | The id of the page this one is a sub-page of. Sub-pages move with their parent; a sub-page moved on its own to another folder leaves its parent, and the key goes. On a project's `_project.md` it is the page or project this one is shown in; the project's folder stays where it is. |
| `icon`, `cover` | The page's icon (an emoji, or `icon:name` from KastenFlow's line icons) and cover. |
| `font`, `width`, `text` | The page's own style, when it differs from the app's: `font: sans`, `serif` or `mono`; `width: normal`, `wide` or `full`; `text: small` or `normal`. Another value is kept and ignored. |
| `opens` | How the page and every page inside it that says nothing itself open when clicked, and the links on it: `here` (the full page), `peek-side`, `peek-center`, `right`, `tab` or `stack`. On a project's `_project.md` it is for all of the project's pages. Without it, the page or project above or the app's settings decide. Another value is kept and ignored. |
| `layout` | How the page is drawn: `sections` (each `---` section as a card), `smart` (the page draws itself from the code in its `.smart` folder, see [Smart pages](#smart-pages)) or `talk` (its slides stand beside it, see [Talks](#talks)). Another value is kept and ignored. Agents cannot set `smart`. |
| `slides-theme` | On a talk: the look of its slides, a built-in theme by its name (`Classic`) or the vault path of a template deck (`templates/slides/ours.deck`). Without it, Light. |
| `language` | The language the page is written in, by its code (`da`, `pt-BR`), when a person picked one: a screen reader and a spelling check go by it, also on published pages. Another value is kept and ignored. |
| `children_order` | On a parent page: a list of its sub-pages' ids, first to last, in the order they are shown. Sub-pages left out follow alphabetically, ids that are no longer sub-pages are ignored, and moving a sub-page out of its parent does not touch the parent's file. |
| `locked` | `true` keeps agents from editing the note. Only a person sets or clears it. |
| `hidden_from_ai` | `true` hides the page and its sub-pages from every AI; on a project's `_project.md`, everything in the project. `false` shows one page inside something hidden. The nearest choice wins: the page's own, then the pages it is inside, then the folders, from the innermost out. A value that is not plainly a no hides. Only a person sets or clears it. |
| `props.home`, `props.page_template` | On a project's `_project.md`: the sections its home shows, in order, and the template its new pages start from. |
| `props.home: true` | On a page (`type: page`): it is the app's Home, and opens wherever the app goes Home. When several pages say so, it is the one made first. A copy of the page and a template made from it are written without the line. |

Any other key, and any Markdown KastenFlow does not draw itself, is kept byte for byte on every save.

### In the text

| Written as | Is |
|---|---|
| `[[Title]]`, `[[Title#Heading]]`, `[[Title\|alias]]` | A link to another note. Alone on its line, it shows as a page block. |
| `[[projects/trip/pages/plan\|Plan]]` | A link to a note by its path (without `.md`), written when other notes share its title. A title several notes share goes to the one in the linking note's project first. |
| `![[Title]]` | The note, shown in place |
| `Some words ^k3x9ab` | A block's name: `^`, then letters, digits and hyphens, after a space at the end of a paragraph, a list item or a heading. After a table, a code block, a quote or a whole list it stands alone on a line, with an empty line before it. The page does not show it |
| `[[Title#^k3x9ab]]`, `![[Title#^k3x9ab]]` | A link to the block of that name, and that block shown in place |
| `![[boards/plan.canvas]]`, `![[tags/paper.yaml#Pipeline]]` | A whiteboard, or a tag's database view, inside the page |
| `![[Login flow.drawio]]` | A diagram's picture, centred, alone on its line. Inside a sentence, `[[Login flow.drawio]]` is a link that opens the diagram. A file name alone finds the diagram when no other has that name; a path (`library/Login-flow.drawio`) always does |
| `![[photo.png]]`, `![[photo.png\|300]]` | A picture, as Obsidian writes it, alone on its line. A name alone is a picture in `assets/`, or one beside the page; with a folder in front it starts at the top of the vault. A number says how wide it is shown, in pixels, and other words describe the picture |
| `[[2026-10-02]]` | A link to that day's journal page; the calendar shows the note on that day, at the time written right after the link (`[[2026-10-02]] 14:30`, 24 hours) |
| `- [ ] Call the bank @2026-10-02 14:30` | A to-do, due that day, and at that time if one follows (`[[2026-10-02]] 14:30` works too; `📅 2026-10-02` gives a day only). Only a day on the calendar counts: `2026-02-30` is plain text |
| `- [ ] Water the plants every monday @2026-12-28` | A to-do that repeats. See [To-dos that repeat](#to-dos-that-repeat) below |
| `> [!tip] Title` | A callout, as GitHub and Obsidian write them. `[!tip]-` starts folded and `[!tip]+` open, both with an arrow to fold it. The title may hold bold words, links and formulas |
| `<details><summary>Title</summary> … </details>` | A toggle |
| `![[Trip#view:Board]]` | A view of the project *Trip*, live, on a line of its own: `Tasks`, `Board`, `Timeline`, `Pages` or the name of a view saved in the project. Before the `#` stands a link to the project's page, rewritten with it when the project is renamed, and the name of a saved view is rewritten when the view is renamed in the app; `![[#view:Board]]` means the project the page itself is in. An app without these views reads it as a link to the project's page |
| `![[#view:Today]]` | A part of Home, live, on a line of its own, by the name it has in the app: `Today`, `To-dos`, `Recent`, `Projects` and the others. In a page of a project, a view of the project with that name comes first |
| `<!-- columns -->`, `<!-- columns 30/70 -->`, `<!-- column -->`, `<!-- /columns -->` | Page columns. See [Columns](#columns) below |
| `<!-- view gallery -->`, a list of `[[links]]`, `<!-- /view -->` | Pages you picked, shown as a view. See [Views of pages](#views-of-pages) below |
| `<!-- look: steps -->`, `<!-- say -->`, `<!-- show -->` | What you chose for the slides of a talk. Alone on a line at the top level of the page they are never shown, and they move with their block. See [Talks](#talks) below |
| ```` ```widget ```` | A widget, drawn from the lines of the block. See [Widgets](#widgets) below |
| `==words==` | Highlighted words, as Obsidian writes them |
| `<br>` in a table's cell | A new line inside the cell |
| `<span style="color: red">…</span>` | Coloured text (`background-color` for highlighted text) |
| `$x^2$`, `$$ … $$` | Maths, read as Pandoc reads it |
| `[text](kasten:note/<id>#Heading)`, `kasten:note/<id>#highlight=<id>`, `kasten:note/<id>?section=Title&n=2`, `kasten:pdf/sources/paper.pdf?page=12&highlight=<id>`, `kasten:board/boards/plan.canvas?node=<id>`, `kasten:deck/library/talk.deck` | A link to a place: a page by its id (so a rename or a move does not break it) at a heading or at a highlight on a page kept from the web, a PDF at a page and highlight, a whiteboard at a card or section, a deck. Following one only opens it; one whose target is gone says so. "Copy link to this location" in a heading's, a highlight's or a section's menu writes one |
| `[@vaswani2017attention]`, `[@key, p. 4]`, `[see @a; @b]`, `[-@key]` | A citation of a work in the bibliography, written as Pandoc writes it: inside square brackets, an `@` after the bracket, a space, a `;` or a `-`. An address (`a@b.com`), a link's text, a `[[wiki link]]`, code and the frontmatter hold none. See [The bibliography](#the-bibliography) |
| `![](../assets/photo.png)` | An image or file in `assets/`, linked relatively |
| `![1.50](../assets/photo.png)` | A picture with no alt text, shown at 1.5 times its size |

### Widgets

A fenced block with the word `widget` is a small block that the app draws from its lines: a counter, a clock, a list of tasks, a calculator.

````markdown
```widget
counter: Glasses of water
value: 3
goal: 8
```
````

The lines are the whole of it: nothing about a widget is kept elsewhere, and other editors show them as text. A click that changes a value writes only that value's bytes; settings and parts that are not known stay as they are. [Widgets and blocks in a page](widgets.md) lists every part and setting.

A form is a widget too, so a page with a form is a page like any other:

````markdown
```widget
form
tag: reading-log
help: One entry for each book you finish
ask: author (required)
ask: status
body: yes
```
````

It is not kept in the tag's YAML, because it is something to open, pin and embed, which only pages are, and a tag can have several. It is not a layout named in the frontmatter, because a version that does not know forms would show an empty page. As it is, KastenFlow 1.2.5 and older, and every other editor, show the lines above as a block of text and leave them alone. The pages it makes are ordinary pages with the tag and its properties; nothing in them says that they came from a form.

### Columns

Columns are written as HTML comments on lines of their own, so any other Markdown program shows the text in order:

```markdown
<!-- columns 20/30/50 -->

First column.

<!-- column -->

Second column.

<!-- column -->

Third column.

<!-- /columns -->
```

- `<!-- columns -->` opens the block, `<!-- column -->` starts the next column and `<!-- /columns -->` closes it. An opener may carry a ratio, `columns 30/70`, as whole numbers that give the widths in percent; without one the columns are equal. A ratio that is not whole numbers separated by slashes (for example `wide` or `0.4/0.6`) does not make columns.
- Markers are recognised only when they stand alone at the top level of the page. Inside a code block, a list, a quote, a larger HTML block, or inside another columns block they are plain comments and show as written. A block with a missing closer and a stray marker are not columns.
- The spacing, capital letters and trailing spaces you write in a marker are kept. When a column is edited, only that column's text is rewritten.

### Views of pages

A fixed list of pages can be shown as a list, a table, a gallery or a board. In the file it is an ordinary list of links between two HTML comments, so any other Markdown program shows the list:

```markdown
<!-- view gallery {"name":"Reading","card_size":"large"} -->

- [[Page one]]
- [[projects/trip/pages/plan.md|Plan]] words beside a link are kept

<!-- /view -->
```

- The word after `view` is the kind: `list`, `table`, `gallery` or `kanban` (`board` is read as `kanban`). Any other word is a plain comment.
- The settings are one JSON object after the kind, on the same line, and are left out when there are none. They have the keys of a tag's view (`columns`, `sort`, `filter`, `group_by`, `widths`, `card_preview` and so on), a `name` that is only a heading, and `properties` for choices kept with the view, written as in a tag's file: `"properties":[{"key":"status","type":"select","options":["Todo","Doing","Done"]}]`. Keys the app does not know are kept.
- Characters that would end the comment or read as a link are written as JSON escapes: `--` as `\u002d\u002d`, `>` as `\u003e`, `[[` as `\u005b[`.
- Between the comments stands one bullet list (`-`, `*` or `+`) whose items each begin with a `[[link]]`, or nothing. With anything else in it, the comments and the list are ordinary blocks. Lines indented under an item belong to it.
- The order of the links is the order of the pages, unless the view has a `sort`. The links follow a rename or a move like any other link. A link whose page is in the trash stays, and its page shows again when it is restored.
- A view stands at the top level of a page, or in a column, a toggle or a callout. In a list, a quote or a code block it is not a view.
- The pages themselves say nothing of it: no tag, no property. Changing a view rewrites only the settings or the links that changed; every other byte stays.

## Tags and properties

`tags/<name>.yaml` gives a tag its properties and views:

```yaml
name: paper
color: blue
properties:
  - {key: status, type: select, options: [Idea, Drafting, Submitted]}
  - {key: deadline, type: date}
  - {key: related, type: relation}
views:
  - {name: Pipeline, type: kanban, group_by: status}
  - {name: Deadlines, type: calendar, date: deadline}
  - {name: All, type: table, sort: [{key: deadline, dir: asc}]}
```

Property types: `text`, `number`, `select`, `multi_select`, `date`, `checkbox`, `url`, `relation` (note ids) and `formula`. View types: `table`, `kanban`, `list`, `calendar`, `gallery`, `timeline` and `chart`. Comments and unknown keys in the file are kept. A view of a type KastenFlow does not know is not shown, and stays in the file as it is written, in its place, when the other views change.

### New names and types

What a new name does is written into every file that says the old one, in one change:

- **A property** is renamed in the notes that carry the tag (the key under `props:`, in its place), in the tag's file (its properties, views and formulas), and in the filters, sorts and columns of collections, projects' tables and smart pages that ask for the tag. Another tag that has a property of the old name keeps it, and a note with both tags then has both.
- **An option** is renamed the same way: in the values of the notes and wherever a view, collection or table names it.
- **A type** that changes writes each value the way the new type holds it (`"12"` becomes `12`, `a, b` becomes a list). A value the new type cannot hold stays in the note as it is written. Options that notes use and the property lacks are added.
- **A tag** is renamed in the `tags:` of notes and templates, its file moves to `tags/<new name>.yaml` with the new `name:`, and links, whiteboards, collections, tables and smart pages that name it follow. When a tag has the new name already, the two become one: its file keeps its own properties and gets those it lacks, the other's views come after its own, and the other file goes to `.trash/`. `#words` in the text of a page are text and stay, and `trip/2026` is a tag of its own.

Every other byte of these files stays as it was. Taking a property or an option off the list changes no note.

### Formula properties

A `formula` property has a `formula` key and is worked out when the rows are read. It is never stored in a note, and a note cannot set it.

```yaml
properties:
  - {key: deadline, type: date}
  - {key: tasks, type: relation}
  - {key: days_left, type: formula, formula: "days_until(deadline)"}
  - {key: points, type: formula, formula: "sum(tasks.points)"}
```

A formula is at most 400 characters, up to 8 calls deep and 60 parts. Values are numbers, `"text"`, property names (and the built-in `title`, `created`, `updated`, `modified`), a relation's number as `relation.key` (inside `sum`, `min` or `max` only) and calls of `days_until`, `days_since`, `count`, `count_backlinks`, `sum`, `min`, `max` and `if_empty`. There are no operators. A formula that cannot be read, names a property the tag lacks, or uses another formula or itself is refused when the schema is saved, with the position of the mistake. A view can filter and sort by a formula, with the extra filter operators `gt`, `gte`, `lt` and `lte`, which compare numbers.

### Which rows a view shows, and in which order

The app and the tools for agents follow the same rules, so both see the same rows in the same order:

- Text is compared without capitals and accents, and numbers in it count as numbers: "Item 2" comes before "Item 10".
- A number property is sorted by number, a day by day, a select by the order of its options, a relation by the titles of its notes, a tick with the ones not ticked first.
- A value that is not of the property's type ("many" in a number property) comes after those that are, and rows without a value come last, whichever way the view is sorted. Rows that are equal are in order of their title, then of their path.
- `modified`, `created` and `updated` are filtered as days and sorted as moments.
- A filter on a relation holds the id of a note; its title is understood as well.
- A filter with a word for days keeps the word (`{key: due, op: is, value: this-week}`), so the view moves with the calendar. See [Days](#days).

### View settings

Each view is a map with a `name` and a `type`. Keys a version does not know are kept. These are checked when the schema or its views are saved, and a wrong one is refused with a plain sentence:

| Key | Views | Meaning |
| --- | --- | --- |
| `group_by` | kanban, table, timeline, chart | The property rows are grouped (or laned) by: a select, multi-select, checkbox, date or relation property for a table, a select, multi-select or relation for a timeline, any property (or `created`, `updated`) for a chart. |
| `sort` | table and others | A list of `{key, dir}` with `dir` `asc` or `desc`; later entries break ties. |
| `filter`, `filter_mode` | all | A list of `{key, op, value}`; `filter_mode: any` matches a row that meets any filter, otherwise it must meet all. |
| `sub_items` | table | `true` shows sub-pages as rows inside their parent. `hide_sub_items: true` on other views hides them. |
| `calcs` | table | A map of column key to a calculation: `count`, `count_empty`, `count_not_empty`, `unique`, `percent_checked`, `sum`, `average`, `median`, `min`, `max`, `earliest`, `latest` or `range`, each valid for its column's type. Present (even `{}`) it shows the calculation row. |
| `wrap` | table | `true` lets cells use two lines. |
| `density` | table | `compact` or `comfortable`. |
| `freeze_title` | table | `false` stops the title column staying in place. |
| `order` | all | A list of note ids: the rows in that order, used only while the view has no `sort`. Ids no row has are ignored; rows left out follow at the end. |
| `limit`, `page_limit` | all but calendar and chart | How many entries are shown before **Show more**: a whole number, or `all`. `limit` is for the view on its own (`all` when absent), `page_limit` for the view put in a page (`15` when absent). It counts in each group or column, and in a timeline the rows of each lane. |
| `start`, `end`, `scale` | timeline | `start` is a date property (or formula); `end` is a date property or absent; `scale` is `week`, `month` or `quarter`. |
| `chart`, `interval` | chart | How it is drawn: `column` (when absent), `bar`, `line`, `area`, `pie`, `ring` or `number`. A date in `group_by` is gathered by `day`, `week`, `month` (when absent), `quarter` or `year`. |
| `measure`, `value` | chart | `count` (when absent), or `sum`, `average`, `min` or `max` of `value`, a number property or a formula. |
| `color_by` | chart, kanban | A second property told apart by colour. |
| `largest_first`, `hide_empty`, `numbers` | chart | `true` puts the largest group first, leaves out empty ones, shows the numbers under the chart. |

```yaml
views:
  - {name: Plan, type: timeline, start: begin, end: finish, group_by: status, scale: month}
  - {name: Spent, type: chart, chart: column, group_by: day, interval: month, measure: sum, value: price, color_by: status}
  - {name: Work, type: table, group_by: status, sub_items: true, calcs: {points: sum}, wrap: true, density: compact, filter_mode: any}
```

## Collections

`views/<name>.yaml` is a saved search. It keeps the search, never the notes it finds: the app looks them up each time the collection opens.

```yaml
format: 1
name: Recently changed research
icon: book
query: "#paper"
when: {updated: last-30-days}
filter:
  - {key: status, op: is, value: Analysed}
sort: [{key: updated, dir: desc}]
display: {type: list, limit: 200}
```

- `query` is what the search box reads (words, `#tag`, `project:`, `under:`, `type:`). `when` names a day field (`updated`, `created` or `on`) and a span (`today`, `yesterday`, `tomorrow`, `this-week`, `last-week`, `last-7-days`, `last-30-days`, `next-7-days`, `this-month`, `last-month` or `this-year`), so it stays relative. A filter of a day takes the same words and `overdue`: `{key: deadline, op: is, value: next-7-days}`. See [Days](#days) below. `filter` and `sort` are a tag view's. `display` is a view `type` (a collection is drawn as a table, a list or a gallery), `columns` and a `limit`.
- A change rewrites only the lines of the key it changes; comments and keys KastenFlow does not know stay. A file made by a newer version, or one that cannot be read, is listed with the reason and left as it is.
- A person saves collections; an agent can read them. A collection moves to the trash and comes back like a page does.

## Days

A time stamp carries the writer's distance from UTC (`2026-12-24T23:30:00+13:00`), and the day it stands for is the day it was there: that note is on 24 December everywhere, also when it is read in another time zone. A stamp in UTC (ending in `Z`, as older versions wrote some) is read as the day it was on this computer. Files are never rewritten for this.

The words for days mean the same in filters, collections, the search box (`updated:this-week`) and for agents:

| Word | Days |
|---|---|
| `today`, `yesterday`, `tomorrow` | That day |
| `this-week`, `last-week` | The whole week; it starts on the day chosen in Settings, and on Monday for agents and the command line |
| `last-7-days`, `last-30-days` | 7 or 30 days, today the last of them |
| `next-7-days` | Today and the 7 days after it |
| `this-month`, `last-month`, `this-year` | The whole month or year |
| `overdue` | Every day before today, for what is not done |

### To-dos that repeat

A to-do repeats when its line ends in plain words for it: `every day`, `every 3 days`, `every weekday`, `every monday`, `every monday and thursday`, `every 2 weeks`, `every month`, `every month on the 1st`, `every month on the last day`, `every year`. Only its day, a time and `#tags` may stand after them. Any other sentence with "every" in it is left alone.

Ticking such a to-do keeps the done line and writes the next one under it, with the first of its days that is after today, in the same change. Unticking it takes the next one back, unless you changed that one. When the same to-do already stands under it, open or on that day, ticking writes no second one. This is the same on a page, in Tasks and for agents. Nothing else is written, so another editor shows ordinary to-dos.

`every month` and `every year` keep the day of the month the to-do is on. When the next month is too short for that day, the to-do comes back on its last day, and the line says from then on which day is meant: `Report every month @2027-01-31` is followed by `Report every month on the 31st @2027-02-28`, and that one by 31 March.

### Captures from the web viewer

The [web viewer](../packages/web-viewer/README.md#what-a-capture-looks-like) adds what is written on a phone as new files in `inbox/web/`, named `<date>-<time>-<id>.md`. Each is a card with two keys of its own:

| Key | Meaning |
|---|---|
| `capture: web` | The viewer made this file. |
| `journal: <day>` | The text is a line for the journal page of that day (`YYYY-MM-DD`), not a note for the inbox. |

Without `journal`, or with a day that is not on the calendar, the file is a note in the inbox like any other. With it, KastenFlow puts the text at the end of that day's page and moves the file to the trash. The page is made if it is not there yet, from the journal template, and what it already holds stays byte for byte. Several captures for one day go in by `created`, the oldest first. All that wait are taken in as one change, so one undo takes them back.

The commit of that change names the captures by their ids, apart by spaces, in the trailer `Kasten-Captures: <id> <id>`. A capture named there is never put into a page again. If its file is in the trash, one that arrives again goes there too. If it is not, the change was undone, and the capture stays in the inbox.

A capture that is empty, larger than 1 MB, unreadable or a link stays where it is. The two keys mean this only together, in a file directly in `inbox/web/`: in any other note they are your own.

## Projects

A project is a folder, `projects/<name>/`, with its page `_project.md` (type `project`). The Projects view reads these properties from the page's `props:`:

```yaml
props:
  summary: One line on what the project is
  archived: true            # hides it from the sidebar's list
  status: Active            # Active, Paused or Done; no status reads as Active
  health: At risk           # On track, At risk or Blocked
  next_action: 01K5Y2N0...  # the id of a note tagged #task
  last_review: 2026-10-01   # a day, YYYY-MM-DD
  review_after: 2026-10-15  # the day the next review is due
  paused_until: 2026-11-20  # with Paused: the day it comes back by itself
  paused_for: under review  # with Paused: why, in a few words
```

**A page with pages inside it is a project.** When a person puts a page inside one of the `library/`, or starts a whiteboard, a deck or a view in a page that holds pages already, that page becomes a project in one commit: `library/trip.md` goes to `projects/<name>/_project.md`, a folder named after its title, and the pages inside it go to the folder's `pages/` and `cards/`. Every link, comment, highlight and whiteboard follows. The page keeps its `id` and its text. Its header says `type: project`, has a `title` where only the file's name said it, and `home: false` in `props:`, so that it looks as it did. Nothing moves because a vault is opened or a page is looked at, and a vault where pages hold pages by `parent` alone stays as valid as it was. These stay pages, with their sub-pages as they are: the app's Home, a smart page, a talk, an archived page, and one that the backup or the choice of what AI may see would treat in another way as a project. What agents write makes no project of a page.

KastenFlow writes `status`, `health`, `next_action`, `last_review`, `review_after`, `paused_until` and `paused_for` in one change that checks them first: the status and health are from their lists, the days are real days, the next action is a task note (the note is given an id if it has none, in the same change) and a tag on the page may not define `status` or `health` with other options. A status written by hand that is not one of the three reads as "Other" and is left as it is. A project's tasks are its notes tagged `task`, counted by their `status` (Done or not) and their `due` day; its to-dos are the `- [ ]` lines in its notes.

A **paused project** with a `paused_until` reads as Active from that day on, without anything being written: the page still says Paused until its status is changed. Changing the status to Active or Done takes `paused_until` and `paused_for` away in the same change; without the status Paused they mean nothing. KastenFlow 1.2.5 and earlier do not know the two properties, keep them, and show such a project as Paused until someone changes it.

**How a project stands** is a line under the heading **Updates** on its page, newest first:

```markdown
## Updates

- 2026-10-08 At risk: The venue is late, the speakers are booked
- 2026-10-01 On track: All booked
```

A line is a day, then On track, At risk or Stuck, a colon and one sentence. KastenFlow adds the newest above the others and sets `health` to match in the same change (Stuck is kept as `Blocked`); it makes the heading at the end of the page when there is none, and leaves everything else on the page as it is. The line with the latest day is the one the app shows. A line written by hand counts as well, with or without a state or a day; to-dos, lines inside another line and code blocks do not.

A **project update** is an ordinary page tagged `project-update` with a `date` property, made from the `project-update` template (Progress, Decisions, Blockers, Next action). The newest one, by its `date`, is the project's last update.

**The Inbox and reviews** use ordinary properties and pages. A note put off in the Inbox carries `review_after: 2026-10-15` in its `props:` (the same name a project uses for its review day): it is left out of the Inbox's list until that day and is otherwise untouched. A web capture that was dealt with has `status: Filed` and may carry `reading: Unread`, `Reading` or `Finished` (the `capture` tag's own properties). A review saved as a note is an ordinary page tagged `review` with `props: {review: weekly, date: 2026-10-11}`; which days a review was marked done is not kept in the vault.

A **project setup** (Research, Paper, Talk, Course, Experiment or Trip) adds a few pages, and sometimes a whiteboard or a deck, to a project as one change. Its files go under the project's folder (`pages/`, `boards/`, `decks/`); a tag schema it brings (`tags/reading.yaml`) goes in `tags/`. A file that is there already is never replaced, and an existing project page only gains the properties it lacks.

### Project bundles

A project can be exported to a **bundle**, a folder outside the vault that holds the project and what it uses, and imported into any vault. A bundle is plain files:

```
trip-bundle/
  kastenflow-bundle.json      the manifest
  projects/trip/              the project's folder, with the small files that belong to its pages
  assets/                     the pictures and files it uses, each with its small .meta file
  sources/                    the PDFs it refers to, with their highlights
  tags/                       the schemas of the tags its notes use
  references.bib              the works it cites, as written, with the @string macros they use
```

The manifest lists every other file with its size and SHA-256:

```json
{
  "format": "kastenflow-bundle",
  "version": 1,
  "made": "2026-10-11T09:00:00Z",
  "app": "KastenFlow 1.2.0",
  "project": {"folder": "trip", "title": "Trip", "id": "01K5Z000000000000000000001"},
  "files": [{"path": "projects/trip/_project.md", "bytes": 61, "sha256": "…"}],
  "references": ["vaswani2017attention"],
  "outside": ["3 links lead to notes outside the project"]
}
```

Nothing of the vault's history, `.kasten/`, trash, chats or settings goes in, nor other projects or files the project does not use. Exporting writes only into a new or empty folder outside the vault. Importing refuses a bundle with a file missing or changed, a path that is not plain or that is not the project's, `assets/`, `sources/`, `tags/` or `references.bib`, and a version newer than the program knows. What the vault already has is settled in the open: the project goes to a free folder name; notes with ids the vault has get new ones; a picture or PDF with the same name and the same bytes is used as it is, one with other bytes comes in under a free name; a tag schema the vault has is kept; a work with a key the vault has for another work comes in under a new key and the project's citations follow. The whole import is one change that undo takes back.

## Whiteboards

Boards are [JSON Canvas](https://jsoncanvas.org) files, `.canvas`:

- `file` nodes point to notes by vault path;
- `text` nodes are stickies, shapes and drawings, and `group` nodes are sections;
- `link` nodes are web pages;
- edges connect nodes, with optional labels;
- colours are the six JSON Canvas presets (`"1"` to `"6"`: red, orange, yellow, green, cyan, purple) or a `#rrggbb` value, which is how KastenFlow writes its pink, brown and grey.

Anything only KastenFlow uses sits under an `x-kasten` key, which other tools ignore:

- how cards show and which sections are folded;
- a shape's outline, such as `diamond` (other tools show its label as a card);
- a drawing's line, as `x,y` points and a pen width (other tools show an empty card);
- a connection's line (straight, curved or elbowed) and its dashes.

A board's sections are also its slides when it is presented.

## Slide decks

A deck is a `.deck` file: JSON written the same way every time (keys in alphabetical order, two-space indent), so a change to a deck shows in git as a few lines. It holds the whole deck: the theme, the slides with their text, shapes, speaker notes and steps, and the sections. Pictures are not inside it; a deck names them by path, such as `assets/figure-3.png`, exactly as a note does. [The Slides deck format](slides-format.md) describes every part.

- A deck made without a project goes in `library/`; one made in a project goes in that project's `decks/`. A deck can sit anywhere else in the vault too.
- Keys a version does not know are kept when it saves the deck again, so a deck edited by a newer KastenFlow survives an older one. A deck newer than the running KastenFlow is refused, never rewritten.
- A save never replaces a deck that changed since it was read: the save goes to a copy beside it (`talk (conflict 2026-09-29 14-05).deck`), and nothing is lost.
- Anything only KastenFlow uses in a deck sits under keys other tools ignore; the file is plain JSON, so a script can read or write it. KastenFlow notices a change made outside it and saves it in history, as it does for notes.

## Diagrams

A diagram is two files side by side:

- `name.drawio` is the source: the uncompressed `mxfile` XML that the diagram editor (draw.io) writes, kept as the editor wrote it (one element to a line, so a change shows in git as a few lines). Any draw.io app opens it. A diagram another program saved compressed is kept as it is until the editor saves it again, and the editor writes it uncompressed.
- `name.drawio.svg` is its picture, an ordinary SVG that pages, slides and whiteboards show, so no editor is needed to see a diagram. Its last line is a comment, `<!-- kasten-source: 3f9a… -->`, naming the source it was drawn from: a picture whose comment does not match the source is out of date, and one that is missing is drawn again the next time the editor is at hand. The picture is derived: it can be deleted and drawn again.
- A diagram an agent made or changed gets a **draft picture** from KastenFlow itself, so it shows at once without the editor: plain `<text>` and shapes, no scripts, and the source in the SVG's `content` attribute, so it is still a valid `.drawio.svg`. A comment, `<!-- kasten-draft -->`, just before the `kasten-source` line marks it. A draft is approximate (a library icon is drawn as a labelled box); the editor draws the exact picture the next time the diagram is open and replaces the draft, and a draft is never written over a picture the editor drew for the same source.

The file name is the title with its case kept (`OAuth-flow.drawio` reads "OAuth flow"); a name already taken is numbered (`-2`). A diagram made without a project goes in `library/`; one made in a project goes in that project's `diagrams/`; one can sit anywhere else too.

- The two files are written together or not at all, and they move, rename, duplicate, go to the trash and come back together. Links (`![[name.drawio]]`) and whiteboard cards that name a diagram follow it when it is renamed or moved.
- A save never replaces a diagram that changed since it was read: the save goes to a copy beside it (`flow (conflict 2026-10-06 14-05).drawio`), and nothing is lost.
- The source must be a well-formed `mxfile` (or `mxGraphModel`) with no entity declarations, at most 5 MB; the picture must be a well-formed SVG with no scripts, event handlers, external references or embedded pages (the editor's own HTML labels are allowed). KastenFlow refuses what is not, and the check is run again when two computers' histories are merged. An SVG exported by an agent has what is not allowed taken out first.
- An agent changes the source with typed steps (see the diagram tools in the user guide), which keep every cell the steps did not touch byte for byte; KastenFlow draws the draft picture. An agent never writes the picture itself.

## Animations

An animation is one file in `assets/`, `name.animation.svg`: a valid SVG that shows a still picture, with the program that draws it in its `<metadata>`. Any program that shows an SVG shows the still. There is no `<script>` and no event handler in it, so shown as a picture nothing in it runs.

```xml
<svg xmlns="http://www.w3.org/2000/svg" xmlns:kasten="https://nbharathik.github.io/kastenflow/animation" width="960" height="540" viewBox="0 0 960 540" role="img">
<title>A ball that grows</title>
<desc>A blue ball that grows to twice its size.</desc>
<metadata>
<kasten:animation version="1">
<kasten:settings><![CDATA[
{
  "title": "A ball that grows",
  "description": "A blue ball that grows to twice its size.",
  "width": 960,
  "height": 540,
  "start": "auto",
  "steps": [{ "name": "Start", "at": 0, "seconds": 1.6 }],
  "still": { "of": "3f9a51c07d2be846", "step": 0, "time": 1.6 }
}
]]></kasten:settings>
<kasten:code language="js"><![CDATA[
const ball = circle({ r: 60 });
play(create(ball));
play(ball.to({ r: 120 }));
]]></kasten:code>
</kasten:animation>
</metadata>
...the still picture, ordinary SVG...
</svg>
```

- **In a page** it is a picture. A width a person gave it stands behind the title, as a part of its usual size: `![A ball that grows|0.75](assets/ball.animation.svg)`.
- **The code** stands in lines of its own, so history shows a change as a few lines, and it can be edited in the file. `]]>` in it is written `]]]]><![CDATA[>`, as XML asks.
- **The settings** are one JSON object: `title`, `description` (what the picture shows, for people who cannot see it), `width` and `height` (100 to 4096), `start` (`auto` or `click`), `loop`, `seconds` (how long a film is of what goes on by itself), `inputs`, `steps` and `still`. Keys a version does not know are kept as they are.
- **An input** has a `name`, a `kind` (`text`, `number`, `table` for CSV, or `picture`), an optional `label`, and either its `value` or `asset`, the path of a file in `assets/`. A table's `value` can have a `from` beside it that says where it was read, so newer numbers can be brought in: `{ "kind": "table", "page": "<id>", "index": 0, "heading": "Sales" }` for a table of a page (its id, or its path when it has none; the tables of the page counted from 0; the heading above it) or `{ "kind": "tag", "tag": "paper" }` for the rows of a tag. `value` is always what the program is given, so a reader can pass `from` over, and it has no part in `still.of`.
- **`steps`** says how the steps were when the program last ran (name, start and length in seconds, notes), so they can be named without running it. **`still.of`** names what the still was drawn from: the first 16 hex digits of the SHA-256 of the code, followed for each input by a zero byte, its name, a zero byte, its kind, a zero byte, and its value or path. A still whose `of` does not match is out of date.
- Changing the code, the settings or the still rewrites that part and leaves every other byte of the file. A new title, description or size also changes the `<title>`, the `<desc>`, `width`, `height` and `viewBox` at the top; whatever else another program keeps there stays. Each change is one entry in history, and Undo takes it back. A change made on an older reading of the file is refused, and nothing is lost.
- The still is cleaned as every SVG is: no scripts, no event handlers, nothing loaded from elsewhere, no embedded pages. The code is at most 200,000 characters, the settings 1,000,000, the still 4,000,000 and the whole file 5,000,000; there are at most 60 steps and 30 inputs.
- An animation has a companion file in `assets/.meta/` like every picture, goes to the trash and comes back with it. The check of the vault names a file that cannot be read and an input whose file is missing.
- Which programs may start without a click is kept on each computer, outside the vault.

## LaTeX documents

A LaTeX document is a folder, `projects/<project>/latex/<name>/` or `library/latex/<name>/` (or any folder you choose), that holds a **main file** and its other sources. They are plain text files, so any LaTeX editor opens them.

- **Files.** `.tex`, `.sty`, `.cls` and `.bst` files anywhere, and `.bib` files inside a LaTeX folder. Each is at most 200 KB. A folder is a document when it holds a main file: a `.tex` with `\documentclass`, one that another file names with `% !TEX root = file.tex`, or the `main` of the settings file. A source file belongs to the nearest document above it.
- **Settings.** An optional `kasten-latex.yaml` beside the main file:

  ```yaml
  main: paper.tex         # the main file (default main.tex, else the first by name)
  engine: tectonic        # tectonic (default), latexmk-pdf, latexmk-xe or latexmk-lua
  bibliography: vault     # vault (the managed sources/references.bib is copied into the build) or local (default)
  locked: true            # keep agents from changing the document
  ```

  Other keys are kept. A file that cannot be read counts as `locked` for agents, and KastenFlow does not write over it. Comments and the order of keys are kept when a setting changes.
- **Text is exact.** Saving keeps line endings and a missing final newline byte for byte. A save never replaces a file that changed meanwhile: it merges, or keeps a copy named `name (conflict <time>).tex`.
- **PDF.** The build's files and its PDF live in `.kasten/cache/latex/`, never in the vault. **Export PDF** writes `<main>.pdf` next to the main file, as an ordinary change; it replaces an earlier export that is a PDF and refuses to replace any other file.
- Hidden files and folders inside a document are never read or written.

## Smart pages

A smart page is a note with `layout: smart` in its header and a folder named like the file with `.smart` on the end, beside it:

```
projects/research/pages/
  conference-tracker.md           the page's notes (frontmatter has layout: smart)
  conference-tracker.smart/
    smart.yaml                    what the page says about itself
    index.html                    the page, drawn in place of the notes
    app.js, style.css, data/…     the rest of its code and any pictures
```

The folder is a companion of the page: renaming, moving, nesting, duplicating, trashing and restoring the page does the same to it, in the same change.

- **Limits.** At most 500 files; 2 MB each and 10 MB together; endings `html`, `js`, `css`, `json`, `svg`, `png`, `webp`, `jpg` and `txt` (and `smart.yaml`). No programs, no hidden names (starting with a dot), no links. Agents write text files only, up to 200 KB at a time.
- **smart.yaml.**

  ```yaml
  version: 1
  title: Conference tracker
  kit: "1"                      # the version of the ready-made parts the page uses
  queries:                      # named lookups of notes by tag
    venues:
      tag: conference
      filter: [{key: deadline_status, op: is, value: est}]
      sort: [{key: paper_deadline, dir: asc}]
      limit: 200                # 1 to 10,000
  views:                        # parts of the page shown alone by ![[Page#timeline]]
    timeline: {title: Timeline, entry: timeline.html}
  size: {height: 480, maxHeight: 900}   # in pixels; a block in a page is never taller than 1,200
  ```

  Filter operators: `is`, `is_not`, `contains`, `empty`, `not_empty`, `before`, `after`. Query and view names use letters, digits, `-` and `_`. Unknown keys are kept.
- The words of `index.html` are indexed for search.
- Who may run a page, and the closed box a page runs in, are described in [Smart pages](smart-pages.md).

## A project's views

The tabs of a project's page beside its fixed ones are kept in the project page's `overview` property: a list of text lines, each one JSON object.

```yaml
props:
  overview:
    - '{"name":"By topic","type":"table","scope":"project","filter":[{"key":"type","op":"is","value":"page"}],"sort":[{"key":"updated","dir":"desc"}],"columns":["type","tags"]}'
    - '{"name":"Board","type":"kanban","scope":"project","of":"tasks","tab":"board","group_by":"status"}'
    - '{"properties":[{"key":"topic","type":"select","options":["Food","Walks"]}]}'
```

- A view has a `name` (at most 60 characters), a `type` (`table`, `kanban`, `list`, `gallery`, `calendar`, `timeline` or `chart`) and a `scope`: `project`, or `vault` for the pages of the whole vault. `of` says what it shows: `tasks`, the notes tagged `#task`, or `pages`; a line without it shows pages. `filter`, `sort`, `columns`, `widths`, `group_by`, `start`, `end`, `date` and `scale` are those of a tag's view.
- `tab` says that the line is the **Board** (`board`), the **Timeline** (`timeline`) or the list of pages that `![[Trip#view:Pages]]` shows (`pages`), which every project has, as you changed it. Without such a line they are as they come.
- One line with `properties` and no `name` holds the properties the project's pages have in its views, written as in a tag's schema.
- A project shows up to twelve views of its own, each name once. A line KastenFlow cannot read stays as it is.
- When a property or an option of `#task` is renamed, the views over tasks follow; views over pages do not, since the property there is another one.

Two more properties of a project's page belong to its overview: `panel_sections`, the sections it shows, in your order, and `pinned_pages`, the ids of the pages pinned to it. Without them it is as it comes.
## Talks

A talk is an ordinary page with `layout: talk` in its header. KastenFlow makes its slides from its words and shows them beside it; nothing of them is saved. The page's title is the first slide, a heading of the first level (`#`) begins a part of the talk, and one of the second (`##`) a slide. Short lines, lists, tables, pictures, code, formulas and quotes go on the slide; longer sentences are what the speaker says, and become the notes.

What you chose otherwise is an HTML comment on a line of its own, which other editors hide:

| Written as | Means |
|---|---|
| `<!-- look: steps -->` after a heading | How that slide is laid out: `steps`, `timeline`, `comparison`, `two-by-two`, `columns`, `table`, `key-number`, `quote`, `picture-right`, `picture-left`, `picture-large`, `picture-full` or `plain`. For a section that takes two slides, one for each: `look: steps, plain`. |
| `<!-- say -->` before a block | The block is said: it is in the notes and not on the slide. |
| `<!-- show -->` before a block | The block is on the slide. |

Without `layout: talk` the comments mean nothing, and stay as they are.

## Saved setups and smart templates

- `templates/setups/<name>.yaml` is a project setup you saved with **Save as a setup…**: `name`, `icon`, `summary`, `home`, `props`, `pages` and `tags`. The keys `boards`, `decks` and `diagrams` are there when it keeps any. Beside it, `templates/setups/<name>/pages/*.md` are the starting pages (the page itself, with its own id, parent and dates replaced by placeholders and the project's name by `{{project}}`) and `templates/setups/<name>/vault/tags/*.yaml` are the tag schemas, views included. Whiteboards, decks and diagrams stand in `boards/`, `decks/` and `diagrams/` with `.txt` after their name (`boards/map.canvas.txt`, `diagrams/flow.drawio.txt` with its picture `diagrams/flow.drawio.svg.txt`), so they are not taken for whiteboards, decks and diagrams of the vault; the manifest names them without it. Links between the kept files lead to the new project's own copies, a deck gets an id of its own, and a diagram is copied byte for byte. Starting a project from a setup copies these in as one change and never replaces a file. Only plain names are accepted: no `..`, no separators, no hidden names, and at most 60 pages and 1 MB, and 40 whiteboards, decks and diagrams of 2 MB each and 8 MB together; a hand-made setup that breaks that is listed but refused when used. These files are not templates for the template gallery and do not show in its list.
- `templates/smart/<name>/` is a smart page you saved as a template: the page's code folder as it was, and its text as `page.txt`. A folder that holds any file a smart page may not have is refused as a whole.

## Automations

An automation is one Markdown file in `automations/`: when it starts, what it does, and, when it asks an agent, what it asks. The app makes and changes these files; they can also be written by hand.

```markdown
---
id: 01KA8Z6V3M5Q9T2R7W4X1Y0BCD
type: automation
title: Weekly review
when: {kind: time, every: week, days: [friday], at: "16:00"}
do:
  - {kind: fill, what: weekly-review, into: page}
  - {kind: ask, engine: claude-code}
limits: {turns: 20, minutes: 10, tokens: 200000, dollars: 0.5, runs-a-day: 10}
created: 2026-10-01T09:00:00+02:00
---

Look at the week's page and add what I should do next.
```

- **`type: automation`** makes it one, in this folder and right in it. Any other file here is an ordinary note, and a note elsewhere that says `type: automation` is a page.
- **`when`** has a `kind`:
  - `time`: `at` is the time of day where you are, `HH:MM`. `every` is `day`, `week` (with `days`, such as `[monday, friday]`) or `month` (with `day`, 1 to 31; in a shorter month its last day);
  - `button`: only when you press Run;
  - `capture`: a new note in the Inbox;
  - `tag`: a note is given the tag named by `tag`.
- **`do`** is a list of steps, done in order:
  - `add-tag` and `remove-tag` (`tag`), and `move` (`project`, a project's folder; without it, the Inbox) change the note that started it, so they go with `capture` and `tag` only;
  - `journal` adds a line (`text`) to the day's journal;
  - `create` makes a page from a `template`, with a `title` and an optional `project`;
  - `fill` writes something the app puts together itself: `what` is `weekly-review`, `sleeping-projects`, `link-suggestions` or `day-summary`, and `into` is `page` or `journal`;
  - `ask` asks an agent the text below the frontmatter: `engine` is `claude-code`, `codex` or `chat`, with an optional `model`, and for `chat` an optional `provider`. There is one at most, and it comes last.
- Texts may hold `{{date}}` and, when a note started it, `{{title}}` and `{{link}}`.
- **`limits`** (optional) stop a run that goes too far: `turns` (1 to 50), `minutes` (1 to 30), `tokens` (1000 to 1000000), `dollars` (0.01 to 5) and `runs-a-day` (1 to 50, a press of Run not counted). The example shows what holds without them.
- **`review: false`** (optional) lets the steps write at once instead of waiting for you to look. It is refused with an `ask` step: what an agent writes is always looked at first.

**What is refused.** A file that says anything this version does not know does not run, and the app says why: an unknown key or kind in `when`, `do` or `limits`, a time that is none, a limit out of range, a step without the note it needs, or a tag added that would start it again. Other keys at the top are kept and ignored. When the app changes a file it writes only the lines of what changed; other keys, comments, line ends and the text stay byte for byte.

**Who may write them.** Only a person. Agents cannot write anything in `automations/`, whatever their mode. Automations are left out of lists, search, to-dos, backlinks and the graph, and are never published. When you rename a tag, the automations that name it follow in the same change, and one that is on stays on. A project is named by its folder, which keeps its name when the project gets another title.

**What is not in the vault.** Whether an automation is on, when it last ran and what came of it are kept in the app's own data on each computer. So a vault from elsewhere starts nothing: each automation is off until you turn it on there, and one that is on in two computers runs on both. It is turned on for the file as you see it; when the file changes in any way, it stops until you look at it and turn it on again. If what the app keeps is damaged, it is set aside and everything counts as off.

**When it runs.** Only while the app is open. A time that passed meanwhile is caught up once, with the newest one; none from before it was turned on is. When the clocks change, a time that does not exist that day is the first moment after it, and one that comes twice counts once. Notes that were there when it was turned on do not start it, nor do notes an automation wrote.

## Files left out of the backup

`.kasten/backup-skip.yaml` lists files over 100 MB that the backup leaves out. It is written by KastenFlow in the same change as the file it names and re-checked on every change:

```yaml
skipped:
  - {path: videos/talk.mov, size: 125829120, since: 2026-10-20T09:00:00Z}
```

An entry is dropped when its file is gone or smaller than the limit. Keys it does not know are kept.

## Favourites, pins and tab sets

`.kasten/desk.json` keeps how you arranged the vault for yourself, so that it is the same on each of your computers:

```json
{
  "favourites": ["library/ideas.md"],
  "format": "kasten-desk",
  "formatVersion": 1,
  "pinnedPages": [],
  "pinnedProjects": ["thesis"],
  "projectOrder": ["thesis", "garden"],
  "tabSets": []
}
```

- It is written a moment after a click and goes into history with your typing, never as a step of its own. Undo and restoring the vault to an earlier time leave it as it is.
- When two computers changed it, it is joined entry by entry: what either added is there, what either took out is gone, and a tab set both saved differently under one name is there twice.
- What is open, and how large the window's parts are, stays on the computer.
- Keys a version does not know are kept. A file that cannot be read is never written over. Agents do not change it.

## Published pages

`.kasten/published.json` remembers what you put on the web: which repository and address the pages go to, and what is there now. It is kept in history with the notes, and only you change it, never an agent:

```json
{
  "format": "kasten-published",
  "formatVersion": 1,
  "site": {"repo": "me/pages", "url": "https://me.github.io/pages/", "public": false, "mark": "01M7…"},
  "items": [
    {
      "id": "01M8…", "kind": "project", "path": "projects/trip/_project.md", "title": "Trip", "slug": "trip",
      "subpages": true, "skip": ["projects/trip/pages/costs.md"], "skipIds": {"projects/trip/pages/costs.md": "01M5…"},
      "listed": false, "at": "2026-12-20T09:00:00Z",
      "pages": [{"path": "projects/trip/_project.md", "id": "01M4…", "title": "Trip", "slug": "", "mark": "9f2c…"}]
    }
  ]
}
```

- `kind` is `page`, `project` or `deck`. A project whose page went out alone is a `page`, and so is a page that became a project since. `subpages` says for a `page` whether what is inside it went along.
- `slug` is the folder on the site; it stays when the title changes, so links that were passed on keep working. The first page has the slug `""`.
- `mark` of a page is a hash of its title, icon, cover and text as they went out. KastenFlow compares it with the note to say what changed since. `mark` of the site is the same word as in the repository, so nothing is ever sent to another one.
- `skip` are pages you left out by hand; `skipIds` finds them again after a move. `listed` lets search engines list the pages.
- Changing or deleting this file changes nothing on the web. So Undo does not take a publish back, and restoring the vault to an earlier time leaves the file as it is: use **What is published**. When two computers published, their lists are joined.
- Keys a version does not know are kept. A file that cannot be read is never written over.

## Highlights and sources

A PDF such as `sources/attention.pdf` has a companion file, `sources/attention.highlights.json`. Each highlight has an id, a page, rectangles, the quoted text, a colour and, when it became a card, the card's id. That card has `type: highlight` and a `source` key.

- A passage that runs over several pages has one highlight on each. They share a `group` key, the id of the first one, and are treated as one: a colour goes to all of them, the comment is the first one's, removing one removes all, and their card has the whole text.
- The file's `title` is the PDF's title, and its `url`, when there is one, the web address the PDF was fetched from. Keys a version does not know are kept.
- **A notes page for a PDF** is an ordinary page (`Notes on <title>` in `library/` when it is made) with two keys in its frontmatter: `highlights_of`, the PDF's path, by which the page is found again wherever it is, and `highlights_taken`, the ids of the highlights it was given. Each highlight is a quotation with a link `../sources/x.pdf#page=3&highlight=<id>` and its comment below it, under a heading for the PDF's chapter. Adding the new highlights only puts text in: one whose id is in `highlights_taken` or linked on the page is not added, so a quotation you delete stays deleted. Without `highlights_of` it is a page like any other.
- Renaming a PDF in KastenFlow changes the title, names the PDF and its highlights file after it, and lets what names the PDF follow in the same change: links in pages and whiteboards, `source` and other paths in frontmatter, `kasten:pdf/` links, the `clip` of figures cut from it and the `file` field in `sources/references.bib`. Other `.bib` files are read only and stay. A PDF renamed outside KastenFlow has to take its `.highlights.json` along by hand.
- Moving a PDF to the trash takes its highlights file with it, and restoring brings both back.
- `verify` reports a highlights file that cannot be read. KastenFlow does not write to it until it is repaired; the PDF still opens.

**Comments and web highlights** are small companion files that sit beside their page and go with it:

- `name.comments.json` holds a page's comments (its `format` is `kasten-comments`): a `comments` array of `{id, anchor, text, author, created, resolved}`, one comment to a line. The `anchor` is `{section, nth, quote, prefix, suffix}`: the section it belongs to, which occurrence of the quoted words, and the words with a little text before and after. `resolved` is `{at, by}` once someone resolved it. An answer is an entry like any other, with the anchor of the comment it answers and `replyTo`, that comment's id; whether it is resolved goes by that comment, and one whose comment is not in the file is a comment of its own. When its author corrected a comment, `text` is the new words and `edited` the time; history keeps the old ones. Versions before 1.2.6 keep both keys and show an answer as a comment of its own. There is no delete; a comment is resolved.
- `name.highlights.json` beside a page kept from the web (a note with a `url`) holds highlights of its text (its `format` is `kasten-text-highlights`): a `highlights` array of `{id, anchor, color, comment, created, card_id}` with the same kind of anchor and the PDF reader's colours. `card_id` is there when the highlight became a card; that card has `type: highlight`, a `[[link]]` to the page and `source: {file: <page path>, highlight: <id>, note: <page id>}`, where `note` finds the page after a rename or a move. A note under `sources/` that is named like a PDF never takes that PDF's own `.highlights.json`.
- An anchor is re-found conservatively: one exact match of the quote places it, several are told apart by the exact text before and after, and otherwise the comment or highlight is shown as detached and nothing is guessed. Keys a version does not know are kept when the file is written again.
- **Marked on two computers**: highlights and comments, in PDFs and in pages, are joined one by one by `id`. The new ones of both are there, and one that was removed stays removed unless the other computer changed it meanwhile. A passage with a `group` stays or goes as one. A comment both reworded has both wordings, one below the other.
- The page and its companion files are one thing: renaming, moving, nesting, converting, duplicating (the companion file is copied), trashing (with sub-pages) and restoring a page do the same to them in the same change, so Undo carries them too. `verify` reports a companion file whose page is gone, or one that cannot be read.

## The bibliography

The works a page or a deck cites are the entries of the vault's `.bib` files, read as BibTeX is read: odd spacing, a missing comma or an entry that never closes costs the entries around it nothing. A key in two files is the first file's.

`sources/references.bib` is the **managed** file, the one KastenFlow writes; it may not exist until a reference is first added. Every other `.bib` file is **read only**: it is listed and cited from, and a copy of its entries (as written, with the `@string` macros they use) can be made into the managed file. An edit changes only the bytes it means to: a value inside its braces or quotes, a new field as a line after the last one, a field taken out with its line, a key; comments, macros, fields KastenFlow does not know, spacing and line endings stay. A new entry is written two-space indented, one field to a line, each value in braces, with a trailing comma:

```bibtex
@article{vaswani2017attention,
  author = {Vaswani, Ashish and Shazeer, Noam},
  title = {Attention is all you need},
  year = {2017},
}
```

A new key is letters, digits and `_ - : . / + ? < > ~ & $`, starting and ending with a letter, digit or `_`, so it can be written as `[@key]` in a page. A reference whose key, DOI or arXiv number is in the bibliography already is refused unless it is said to be another work. Renaming a key is one change to the managed file, the `[@key]` citations of pages, the `citationKey` of pictures' companion files and the citations on decks' slides; citations in a deck's master or layouts are left.

## Images and attachments

A pasted or dropped file is kept once in `assets/`, named by a slug of its name (`assets/figure-3.png`; `-2` when the name is taken). Notes, boards and decks refer to it by that path, and nothing rewrites those paths. The same bytes never make two files: pasting a picture that is already anywhere in `assets/` gives the file that holds it.

What you say while you rehearse a deck is kept in `assets/voice/<deck id>/`, one sound for each slide, named by the slide's id, with `voice.json` beside them: for each slide its `file`, its length in milliseconds (`ms`) and when its steps were clicked (`clicks`). Keys a version does not know are kept.

Each picture also has a small JSON companion file in a hidden `.meta` folder beside it (`assets/.meta/figure-3.png.json`), one key to a line, written in the same change as the picture. Keys a version does not know are kept when it writes the file again.

```json
{
  "id": "01K5ZK0000000000000000AS01",
  "name": "Figure 3.png",
  "sha256": "0c534e15…",
  "bytes": 87,
  "width": 4,
  "height": 3,
  "source": "pasted",
  "createdBy": "person",
  "created": "2026-09-24T08:00:00Z",
  "tags": [],
  "caption": "Scaled dot-product attention.",
  "citationKey": "vaswani2017attention",
  "clip": {"pdf": "sources/attention.pdf", "page": 3, "rect": [72, 300.13, 400, 520.5]}
}
```

`source` is `pasted`, `file`, `pdf-clip` (with `clip`: the paper, the page from 1 and the rectangle in PDF points from the page's bottom left), `agent` (with `createdBy: "agent:<session>"`) or `pptx-import` (with `deck`, the name of the deck it came from). A picture without a companion file, such as one added by hand, is still a picture: it is listed from its file, and gets a companion file with its first change. Where a picture is used is worked out by looking at notes, boards and decks, never stored. Small copies for the gallery are made on demand in `.kasten/cache/thumbs/` and can be deleted at any time.

## History and the trash

- Every change is saved in the vault's own history (a git repository inside the vault), with who made it: you, the app, or an agent session. Recorded versions can be inspected and restored. A remote in `config.yaml` enables backup once you confirm it on each computer; keep an independent backup against disk failure or corruption.
- Deleting a note moves it to `.trash/<time>/`, under its old path, until the trash is emptied. A page's sub-pages go with it into the same folder, and restoring the page brings them back.
- A project goes whole. Trashing `projects/<name>/_project.md` moves the folder `projects/<name>/` to `.trash/<time>/projects/<name>/`, with every file in it, and the pages below its own that are filed elsewhere go into the same `.trash/<time>/`. Restoring the page puts all of it back: as it was when the folder is free; into a folder that is there without a `_project.md`, each file in its place or beside what has it, under a free name; and when another project has the folder, into a free one (`projects/<name>-2/`). Links and paths to what moved then follow, in the project's own files and in the rest of the vault; a web address or code that only looks like such a path stays as it is. Nothing that is there is replaced. Files that a `.gitignore` keeps out of the history stay out of it on the way there and back.
- Emptying the trash takes out only what the history holds exactly. A file it does not hold stays, and so does the page it belongs to (its project's, or the page whose comments or code it is), so that the trash still lists it and it can come back.

- History takes in every file of the vault, also one in a folder with a `.git` of its own. A file that cannot be read (another program holds it, or your account may not open it) is left out of that entry and named in Settings → Vault health; the rest goes in, and the file is tried again every ten minutes.
- While the app rests, KastenFlow packs what git keeps as thousands of small files into a few large ones, so a vault opens as quickly after years as on its first day. Every version stays: a small file goes only when the pack that holds it was just read back whole. Packing stops as soon as anything is written, and can be cut off at any point.

## When something in a vault is damaged

A vault opens even when a part of it cannot be used. The app then works without that part, says so at the top of the window (or in the status bar, where that is shown), and offers the way out in Settings → Vault health. Nothing is deleted on the way.

- **The history.** A `.git` that cannot be used stays as it is until you choose: start a new history, or bring it back from the backup repository or a backup file. The damaged folder is moved to `.git-damaged-<time>` in the vault first, and never deleted. Small damage (git's own list of files, its settings, the name of the newest entry) is mended by itself, and the damaged file is kept beside the new one.
- **A part of the history.** A version, or a list of a folder, that was emptied or cut short is written again from the file or from git's own list, before the next entry, and the damaged one is kept in `.git/damaged-objects/`. A version that no file holds any more is lost; the app says which one, and history goes on. When an entry itself is lost, History shows the ones after it, and the check names what is missing. When a backup cannot take what is damaged, new versions are kept on this computer only, and Vault health offers the ways back.
- **The settings.** When `config.yaml` cannot be read, or is suddenly empty or gone, the last good settings stay in force; a copy of them is in `.kasten/cache/`. Without a copy, the last ones in the history are, and where that has none either, the usual settings are in force and agents ask before every change. **Write the settings file again** puts a good file back and keeps the damaged one beside it.
- **The index.** It is made again from the files.
- **A folder that may not be read.** It is skipped and named; the rest of the vault shows as always.

## Editing outside KastenFlow

The files are yours to edit with anything. KastenFlow watches the folder and picks changes up. It indexes them, and it saves them in history as edits made outside the app. Changes made while KastenFlow was closed are found when the vault opens and become one entry of their own; the app says how many files it was, and **Compare** shows them, with Undo. Where a folder cannot be watched (some network drives), KastenFlow looks for changes every five minutes, and Vault health says so.

**Second copies.** When two versions of a file met, one is kept beside the other under a longer name. KastenFlow knows these names by the day in them, and Vault health lists them. **Compare** shows both versions, and the one you do not keep goes to the trash:

| Left by | Name |
|---|---|
| KastenFlow, when a file changed while you typed | `Plan (conflict 2026-12-24 14-05).md` |
| Get latest | `Plan (from other computer 2026-12-24 14-05).md` |
| Dropbox | `Plan (Mia's conflicted copy 2026-12-24).md`, also in other languages |
| Nextcloud | `Plan (conflicted copy 2026-12-24 140500).md` |
| Syncthing | `Plan.sync-conflict-20261224-140500-ABCDEFG.md` |
| OneDrive | `Plan-LAPTOP-7QK2M9XA.md`, when `Plan.md` is there too |

The index in `.kasten/cache/` is rebuilt from the files whenever it is missing, damaged or out of date.

## Other folders

"Open a folder" in KastenFlow also takes a folder that is not a KastenFlow vault, such as an Obsidian vault. KastenFlow reads it as it is:

- notes stay where they are;
- the sidebar shows every folder outside KastenFlow's own as a folder, under "Folders";
- notes at the top of the folder are pages;
- links, embeds and frontmatter `tags` work as they do in a KastenFlow vault; other frontmatter keys, such as Obsidian's properties, are kept as they are.

Files that end in `.markdown`, or in `.MD`, are pages like those that end in `.md`. A text file in UTF-16 or Windows-1252 opens as what it is and is not changed by reading; the first edit, or a renamed page it links to, saves it as UTF-8, and the app says so. A page over 16 MB, or one that is no text, is in no list: Vault health names it and says why.

KastenFlow adds only its `.kasten/` folder, plus `.git/` if you turn history on.

To bring such notes into KastenFlow's own layout instead, use Import in a KastenFlow vault. The notes become a project, and the original folder is not changed.

## Imports

Notes from another app come in as a project, in one change:

- pages in `projects/<name>/pages/`, in folders as they were in the app, with `parent` set to the page of the folder they were in; whiteboards in `projects/<name>/boards/`; journal days in `journal/`, added under a heading **From <project>** to a day that is there already;
- pictures and files in `assets/<name>/`, PDFs in `sources/`;
- a Notion database as a tag schema in `tags/`, and each of its rows as a page with that tag and its values in `props`. A number's unit is in the property's name (`budget_eur`), and an e-mail address is a link that begins with `mailto:`;
- a page called **Import report** in the project, which lists what was changed on the way and what could not come over.

`.kasten/imports/<name>.json` remembers the import, so that the same folder can be imported again and only what is new comes in. It holds, for each thing in the folder, its name there, a hash of what it held, and where it went. A note that changed in the folder is brought up to date if nobody edited it in the vault, and is only named in the report if somebody did. What you removed from the vault stays removed. You can delete the file; the next import of the folder then starts a new project.

While an import writes, `.kasten/cache/import.json` lists the files it is about to write. If the app or the computer stops before it is done, the next start takes back those that are still as the import wrote them.

## Versions

| Format | KastenFlow | Changes |
|---|---|---|
| 1 | 0.1 | The layout above. |

A change to the layout or to a key's meaning makes a new format, with this table and a migration that runs when an older vault is opened.
