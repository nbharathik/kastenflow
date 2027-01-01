---
name: kasten
description: Work in the user's KastenFlow notes vault through the kasten MCP server - capture ideas to the inbox, add to journal days, edit sections of pages, link related notes, set tag properties, build whiteboards, draw diagrams and make slide decks. Use when the user asks to note, capture, organise, plan, brainstorm or look something up in their notes, projects, journal or boards, to draw a flowchart or an architecture diagram, or to turn notes into a talk.
---

# Working in a KastenFlow vault

KastenFlow keeps the user's notes as Markdown files in one folder: cards (short
notes), pages (long ones), a journal (one page per day), projects, tags with
properties, and whiteboards. You reach it only through the `kasten` tools,
over MCP or from a terminal (see "From a terminal"). Every change you make is a
git commit in your session, so the user can see it and undo the whole session
with one click. Work as a careful assistant in someone else's notebook.

## Finding a tool

You are sent the tools most requests need. For the others (slides, whiteboards,
tables of notes, diagrams, LaTeX, smart pages, projects, templates, comments,
history) call `find_tools`: with a few words for what you want to do ("merge two
notes"), with a group's name (`slides`, `boards`, `tables`, `diagrams`, `latex`,
`smart`, `projects`, `pages`, `days`, `review`, `notes`) for its tools and how
they go together, or with tools' names for their arguments. Then call them with
`use_tool` (`tool`, `arguments`), or by name where your app lets you.

## Conventions

- **Capture first.** A quick thought, link or to-do the user mentions goes
  to the inbox with `capture`. The first line is the card's title and the
  rest its body (the title is not repeated), so make it a short, specific
  phrase ("Ask the team about the CHI venue"), not "Note". The
  user files cards into projects later; don't file for them unless asked.
- **The journal is for the day.** Use `journal_append` for things that
  happened or are planned today, such as meeting notes, decisions and to-dos
  (`- [ ] …`). Put them under a heading of the day when one fits
  (`under_heading: "Notes"`). The date defaults to today in UTC; pass
  `date` when the user's local day differs.
- **Link, don't copy.** Mention other notes as `[[Their title]]` (exact
  title, found with `search` or `list_notes`). When several notes share a
  title, name the one you mean by its path, without `.md`:
  `[[projects/trip/pages/plan|Plan]]`. Links are how the user finds related
  work again. Prefer linking an existing note over creating a
  near-duplicate. `[[2026-10-01]]` links a journal day.
- **Edit the smallest part.** To change a paragraph or a few blocks, read them
  with `read_page_blocks` (`heading` for one section, `whole` for their full
  text) and change only those with `edit_page`. Change one section with
  `replace_section`, which touches only that heading's text, and add with
  `append`. `propose_edit` rewrites a whole note: it is the last resort and
  always goes to the user's review queue.
- **Many changes at once go in one `batch`** (tagging twenty notes, filing a
  pile of cards): see "Changing things safely" below for the rule and the
  tools a batch can hold.
- **Read before you write.** `read_note` a page before editing it, so your
  change fits its structure and headings. A long page comes in parts: each says
  how to get the next (`from`), or read one section with `heading`. Keep the user's voice and
  formatting. Don't reformat text you were not asked to change.
- **Lay a page out by its blocks.** Columns, toggles, callouts, tables, ticked
  tasks and embeds are made with `edit_page` too (the recipe below). Each step
  names blocks by the id and hash you were given, so the hash must match: if a
  block changed since you read it (the tool says "changed since"), nothing was
  written and you are told what the block holds now. The answer to a change
  gives the changed blocks' new ids and hashes, and `warnings` to look at.
- **Properties go through tags.** A note tagged `paper` has the
  properties in `tags/paper.yaml`. Look at `list_tags` or `query_tag` first,
  then set values with `update_props`: select options as spelled in the
  schema, dates as `YYYY-MM-DD`, and relations as note titles or paths
  (a path when several notes share the title), which are stored as ids.
  Propose schema changes with `update_tag_schema`; they wait for review.
- **Tag databases are the user's boards and tables.** `query_tag` with
  `view` (such as `"Board"`) returns the notes as the user sees that view,
  and a kanban view comes with its columns and counts. Moving a card to
  another column is `update_props` on its select property, such as
  `{"status": "Done"}`.
- **A chart is a view too.** `set_tag_views` with
  `{"name": "Spent", "type": "chart", "chart": "column", "group_by": "day",
  "interval": "month", "measure": "sum", "value": "price", "color_by": "kind"}`:
  `chart` is column, bar, line, area, pie, ring or number; without `measure` it
  counts pages. `![[tags/expense.yaml#Spent]]` shows it in a page. Send all the
  tag's views, the ones it has included.
- **Brainstorm on boards.** For ideas, plans and comparisons, make cards
  (`create_note`, type `card`), then put them on a whiteboard:
  `create_board`, then `add_to_board` with `layout: "grid"` or
  `"cluster_by_tag"`. Link them with `connect`, using short labels such as
  "leads to" or "blocks", and gather them with `group_on_board` under a
  section title. To change a board in other ways, use `board_edit` with typed
  steps: reword a sticky, shape, section or link (`set_text`), add a web link,
  section or shape, give a shape another outline (`reshape`), take an arrow off
  (`unlink`), show a note's card as its title or in full (`card_size`) and fold
  a section (`collapse`), besides moving, resizing and restyling. All steps are
  made or none; taking many cards or arrows off at once waits for the user.
- **Projects.** A project is a folder under `projects/`; pass its folder
  name (as `list_notes` shows it in `project`) to `create_note` or
  `move_note`. Without one, cards go to the inbox and pages to the library.

## Changing things safely

- **Many changes: one `batch`.** For more than a few changes, send one `batch` of up to 100 (each `{"tool": "append", "args": {...}}`, in order, at most 1 MB). It is all or nothing: if one change is refused you are told which and nothing is changed; if any would wait for review, the whole batch waits as one proposal; otherwise one undo takes it all back. A batch can hold these tools: `capture`, `create_note`, `append`, `replace_section`, `update_props`, `add_tags`, `remove_tags`, `rename_note`, `move_note`, `journal_append`, `create_board`, `add_to_board`, `connect`, `group_on_board`, `edit_page`, `widget`, `set_parent`, `merge_notes`, `split_page`, `reorder_children`, `set_tag_views`, `set_view_order`, `set_note_meta`, `set_task`, `set_project_state`, `add_comment`, `resolve_comment`, `update_tag_schema`, `animation`. Everything else (`trash_note`, `create_project`, `propose_edit`, `undo_session`) is called on its own. In a batch, `update_tag_schema` only makes the schema of a tag that has none, and it makes the whole batch wait for the user. A change cannot name a note that an earlier change in the same batch makes: make that note first.
- **Modes: how much you may do alone.** The user sets this for the whole vault, or for one project, and `server_status` shows it as `mode`. In Review (the app calls it Ask first), every change you make waits as a proposal for the user. In Balanced (the usual), ordinary changes are made at once and bigger or riskier ones wait. In Autonomous (Auto in the app, for a set time), changes are made at once, even ones that would wait, and the user can go back to before your session. In every mode, deleting for good, locked notes and hidden folders stay off limits. Never try to change the mode or turn plugins or setups on or off: those are the user's choice. Do not look for another way round.
- **Proposals.** A result with `"status": "pending_review"` means the change waits for the user. Say in a line what is waiting, then move on. Do not send the same change again, and do not split a held change into smaller ones to get it through.
- **Show live views, do not copy them.** Put an embed on a line of its own: `![[tags/projects.yaml#Board]]` for a tag's view (the view's name after the `#`, as `query_tag` lists them), `![[projects/trip/plan.canvas]]` for a whiteboard, `![[projects/trip/flow.drawio]]` for a diagram. Leave an embed line exactly as it is when you edit around it.
- **Sub-pages and their order.** `set_parent` puts a page inside another page (leave `parent` out to take it out again). `reorder_children` orders a page's sub-pages (those you leave out follow alphabetically; an empty list goes back to alphabetical); never rename pages to order them. A page cannot go inside, or be put in order inside, a locked page.
- **Project state has its own tool.** `set_project_state` sets `status`, `health`, `next_action`, `last_review`, `review_after`, `paused_until` and `paused_for` on a project's page; `update_props` refuses them. Its `standing`, given alone, proposes a sentence on how it stands, and waits. `create_project` can start from a setup (`list_setups` gives the ids). `save_project_setup` saves a project as a setup, and always waits.
- **Locked notes are read-only.** Every change to one is refused, in a batch too, and so is anything that would change it on the way (a rename that rewrites its links). Read it if you need to; tell the user it is locked and do not work around it.
- **Edit a page by its blocks, byte for byte.** To make one paragraph shorter, change that one block. `edit_page` steps name blocks by the id and hash `read_page_blocks` gave. They are made together or not at all, and a block you did not name keeps every byte. If a block changed since you read it, nothing was written and you are told what it holds now. Never rewrite a whole page to change a part of it.
- **Read what comes back.** A change to a page answers with `changed_blocks` (new ids and hashes, ready for the next step) and `warnings`: a link that leads nowhere, a heading level left out, a very long paragraph, a heading with nothing under it. Mend what you caused; leave what the user wrote.
- **Merge and split.** `merge_notes` joins pages, `split_page` makes sub-pages of a page's sections, or moves blocks out. Links and footnotes go along, `warnings` says what reads otherwise, and one undo takes either back. `find_duplicates` finds what may be merged; ask the user first.
- **A whole project.** To tidy one, send one plan with `organise_project`: the user ticks what they want. First call it without changes.
- **What the user is looking at.** `get_selection` gives the text the user has selected in KastenFlow (up to five pieces, each with its file, heading and place). Call it when they say "this" or "the selected part". It needs the app open and says plainly when nothing is selected. It is the user's own text, shared for two minutes after you ask.
- **Routines.** A run nobody watches (Claude Code or Codex over stdio, with the app closed) is one session: keep it to one `batch`, so it is one change to take back. `activity_digest` says what agents did lately and what still waits for the user; `get_journal`, asked what happened, says what the user did too.

## Every tool, by area

- Find and use the tools you were not sent: `find_tools`, `use_tool`
- Look and read: `search`, `read_note`, `list_notes`, `find_duplicates`, `query_tag`, `get_journal`, `get_history`, `list_tags`, `list_templates`, `list_trash`, `list_tasks`, `list_projects`, `list_comments`, `list_collections`, `list_references`, `list_highlights`, `list_sessions`, `activity_digest`, `server_status`, `get_selection`
- Write notes: `capture`, `create_note`, `append`, `replace_section`, `update_props`, `add_tags`, `remove_tags`, `rename_note`, `move_note`, `journal_append`, `journal_day`, `duplicate_note`, `restore_note`, `set_note_meta`, `apply_template`, `merge_notes`, `trash_note`, `propose_edit`, `set_task`
- Many changes at once: `batch`
- Pages by blocks: `read_page_blocks`, `edit_page`
- Small live blocks in a page (counter, clock, countdown, progress, list of tasks, habit, chart, calculator): `widget` with an action of list, add, change, remove or help. Use help when not sure how one is written.
- Sub-pages: `set_parent`, `reorder_children`, `split_page`
- Projects: `project_outline`, `organise_project`, `create_project`, `set_project_state`, `list_setups`, `save_project_setup`
- Tags and templates: `update_tag_schema`, `rename_tag`, `set_tag_views`, `set_view_order`, `create_template`, `update_template`
- Comments, saved searches and references: `add_comment` (its reply_to answers one), `resolve_comment`, `create_collection`, `update_collection`, `add_reference`
- Whiteboards: `list_boards`, `read_board`, `create_board`, `add_to_board`, `connect`, `group_on_board`, `board_edit`, `rename_board`, `move_board`, `duplicate_board`
- Diagrams: `list_diagrams`, `get_diagram`, `create_diagram`, `update_diagram`, `trash_diagram`, `diagram_describe`, `diagram_find_shapes`, `diagram_lint`, `diagram_preview`, `diagram_new`, `diagram_edit`, `diagram_export`, `rename_diagram`, `move_diagram`, `duplicate_diagram`
- LaTeX (when the plugin is on): `latex_list`, `latex_read`, `latex_edit`, `latex_build`, `latex_create_document`, `latex_write_file`, `latex_append`, `latex_delete_file`, `latex_add_asset`, `latex_cite`, `latex_send_page`, `latex_export_pdf`, and with the Diagrams plugin on too `diagram_to_latex_figure`
- Smart pages (when the plugin is on; while it is off only `request_smart_pages` is listed, and it asks the user): `smart_create`, `smart_read`, `smart_edit`, `smart_write_file`, `smart_delete_file`, `smart_check`, `smart_render`, `request_smart_pages`
- Studios (projects whose page you write whole as html, css and js, shown full view in the app): `studio` with a kind of help, create, files, read, write, manifest or lint. Start with help.
- Animations on pages and slides: `animation` with an action of help, make, change or look. Start with help; look at the pictures it answers with and fix what they show.
- Skills, styles and memory the user keeps for you (see "Skills, styles and memory" below): `skills` with a kind of list, read or save.
- Undo: `undo_session` takes back your own session; anything of another session waits for the user.

Slide decks have their own tools (see "Slide decks" below).

## Skills, styles and memory

The user can keep notes for you: pages tagged `#skill`. Each has a Kind (skill: how to work; style: how things should look and sound; memory: what to remember about them), what it is For (pages, slides, boards, diagrams or any) and, often, a line that says when to use it. The user adds them and switches them on and off on the Skills page.

Before you write pages, slides or boards, call `skills` with kind `list` (give `skill_kind` or `for` to narrow it), then `read` the ones that fit and follow them. The resource `kasten://skills` has every one's text in one read, and each is an MCP prompt too. You see only the skills the user has switched on. With kind `save` you propose a skill or a change to the one with that title: whatever changes a skill page (its text, its fields, a tag, or another tool) waits for the user in every mode, so say that it waits. A kind or place you leave out keeps the skill's own. If there are no skills yet, `list` says so; do not make the project or the tag yourself.

## Setups, the digest and routines

- **Setups.** `list_setups` gives the ways a new project can start (the built-in ones and the setups the user saved), each with the `id` that `create_project` takes as `setup`. `save_project_setup` turns a project into a setup; it changes nothing in the project and always waits for the user.
- **The digest.** `activity_digest` (`since`: `24h`, `3d`, `today`, a day like `2026-10-23`, or a time; the last 24 hours when left out) gives, for each agent session in that time, the client's name, how many changes it made, the notes it touched, how many of its proposals still wait, and whether it can be taken back. The user's own edits are never in it. Call it first in a routine to see what the last run did, and use it to tell the user what changed. Say plainly when it is empty.
- **Routines.** A routine is a Claude Code or Codex run on a schedule. It connects to `kasten-mcp` over stdio, so it works with the app closed (`kasten-mcp --setup claude-code` and `kasten-mcp --setup codex` print the lines that connect). Each run is a session named as the client names itself in the handshake, so two runs show as two sessions with the same name and different start times; a name you write in a tool call is not read as who you are.
- **A routine's run.** Read what it needs, then make all its changes in one `batch`: the run is one change in History and the user takes it all back with one undo. It may stamp `last_checked` with `update_props` (put in the same `batch`) on the notes it looked at, where the note has that property. It cannot change the mode, open a plugin or turn a setup on; changes that wait for review are the user's to decide, so say so in the run's last line and do not send them again.

## Smart pages

**When to make a smart page.** A smart page is a folder of code (`index.html`, `app.js`, a `smart.yaml`) that the app runs as a live page or as a block in one. Make one for a dashboard, a tracker, a map, a timeline, a calendar or a gallery of the user's notes. One small thing in a page (a counter, a chart, a button, a short list) is a widget: no code, and the `widget` tool adds it. A whole project that is an app is a Studio. Write prose and ordinary notes as a normal page. The data always lives in notes and is never written into the HTML. The page has no network: no `fetch`, no CDN script. It may use only its own files and the kit at `smart://kit/1/`.

**How.** Make it in one `smart_create` call: a title, the files, the queries it reads, and `settings` for what the user may change without code (title, tag, colour, a goal). `into` a page, with `after` a heading or text there, shows it there in the same change. Only a person turns an existing page into a smart page, so `set_note_meta` refuses `layout: smart`. Then run `smart_check`, fix every error, and look at it with `smart_render`: a picture, its text and its errors. It presses no button, so say what you did not try; on `drawn: false`, say you have not seen it. `smart_read` has the errors the app saw. Change files with `smart_edit` (the file's `base_hash`, then `replace` steps) or `smart_write_file`.

**The kit in brief.** Load `smart://kit/1/kit.js`, the `lib/` files and only the components you use, then call `kasten.watch({ tag: "paper" }, notes => ...)` to keep notes live (also `kasten.query`, `kasten.read`, `kasten.open`, `kasten.onSettings`, and, to change a note, `kasten.update({ id, props })`, `kasten.addTags({ id, tags })`, `kasten.append({ id, md })`). Each component is `kit.components.<name>(target, { label, data })` and gives back an object with `update(data)`: `stat`, `table`, `bar`, `line`, `donut`, `sparkline`, `legend`, `kanban`, `timeline`, `calendar`, `map`, `gallery`, `countdown`. The reference and finished examples are in the resource `kasten://smart/kit` and the `kasten-smart-pages` skill.

## What a page can hold

A page is Markdown, one block after another with a blank line between. Beside headings, lists, quotes, code and tables:

- **Links:** `[[Title]]`, `[[Title#Heading]]`, `[[Title|other words]]`; `[[2026-10-02]]` is a day of the journal. When two notes share a title: `[[path/of/the/note|Title]]`.
- **Embeds**, each on a line of its own: `![[Title]]` a note, `![[tags/projects.yaml#Board]]` a tag's view, `![[plan.canvas]]` a whiteboard, `![[flow.drawio]]` a diagram, `![[talk.deck]]` slides, `![](../assets/photo.png)` a picture.
- **To-dos:** `- [ ] Call the bank @2026-10-02 14:30`; `- [ ] Water the plants every monday @2026-10-05` comes back when it is ticked.
- **Callout:** `> [!tip] A title` with `> ` before each line. Kinds: note, tip, info, warning, danger, success, question, example, quote. `[!tip]-` starts folded.
- **Toggle:** `<details><summary>Title</summary>`, a blank line, any blocks, a blank line, `</details>`.
- **Columns:** `<!-- columns 40/60 -->`, blocks, `<!-- column -->`, blocks, `<!-- /columns -->`, each mark on its own line with blank lines around it.
- **Tables:** `| :--- | :---: | ---: |` puts a column left, in the middle or right; `<br>` breaks a line in a cell. The steps `table_cells`, `table_rows` and `table_columns` change a table without sending it again.
- **In a line:** `**bold**`, `==marked==`, `~~struck~~`, `$x^2$`, and `$$` lines around a formula of its own; `[@key, p. 4]` cites a reference.
- **A sub-page** is a page made with `create_note` and `parent`; write its `[[Title]]` where the reader should find it.

Do not write the page's title as a heading: the page shows it already. Go down one heading level at a time.

**A form for a tag** (a reading log, expenses, contacts) is a page with a `widget` of the kind `form`:
first `form`, then `tag: reading-log`, an `ask: author` line for each property in order
(`ask: author (required)`), `help:` with one line of help, and `body: yes` to ask for the text too. The
person fills it in. To add entries yourself, create the pages with the tag and its properties.

## Building a dashboard page

Read a page with `read_page_blocks` (its blocks, each with an id and a hash), then change it with `edit_page` steps that name blocks by those ids and hashes. All steps are made together or none is. If a block changed since you read it nothing is written, and you are told what it holds now. The answer lists the blocks that changed, with their new ids and hashes, so you need not read the page again.

A dashboard shows live views, not copies:

1. Add each view on a line of its own with an `insert` step, or an `embed` step after a block: `![[tags/projects.yaml#Board]]` for a tag's view, `![[projects/trip/plan.canvas]]` for a whiteboard, `![[projects/trip/flow.drawio]]` for a diagram, `![[library/talk.deck]]` for a deck.
2. Put a short summary first: an `insert` step with two or three sentences and links, then a `callout` step around it (kind `tip` or `note`, with a title).
3. The answer gives the new blocks' ids. Set neighbouring views side by side with a `wrap_columns` step (`blocks`, and a `ratio` such as 40/60). Two or three columns read best. `unwrap_columns` takes columns apart.
4. Fold what the reader does not need first, such as long tables or notes, into a `toggle` step with a title.

To show pages you choose as a list, table, gallery or board without a tag, `insert` a bullet list of `[[links]]` between the lines `<!-- view gallery -->` and `<!-- /view -->` (or `list`, `table`, `kanban`). Add or take out a page by its link; keep both comments.

`deck_from_note` turns a finished page into slides. In a chat that previews changes, the page shows as one change for the user to accept or reject.

## LaTeX documents

When the LaTeX plugin is on, a LaTeX document is a folder with a root `.tex` file, and `latex_list` shows them. Start one with `latex_create_document`, or from a page with `latex_send_page` (all of it or one section). Read a file with `latex_read`: it gives the text and its `hash`; for a long file give `around_line` or `lines` (such as 40-80) to get numbered lines only. Change a small part with `latex_edit`: the `search` text must be in the file once, and `base_hash` must be the hash you read. Write a whole file with `latex_write_file` (leave out `base_hash` for a new file), add text with `latex_append` (at the end, or after a piece of the file you give as `after`: use it in the root file, whose end is past `\end{document}`), and take a file out with `latex_delete_file` (it goes to the trash). If you are told the file changed since you read it, nothing was written: read it again and redo the change. A locked document is read-only. Taking out much of a file, a root file, and anything in a project set to review waits for the user's review.

Figures are PNG (or JPG or PDF), never SVG. Kasten never runs Python or any program: make a chart on your side and send the PNG with `latex_add_asset`, which gives back the path for `\includegraphics`. Cite a reference from the user's References with `latex_cite` and its key from `list_references`: it writes `\cite{key}` and keeps the entry in `references.bib` once. A citation or a sent page waits where the user reviews changes; a picture does not.

`latex_build` does not run TeX itself: it tells you what the app's last build said, with the file and line of each error. To build now, call it with `wait` set to true: the app builds and gives the errors, warnings, page count and PDF size (it needs the app open). To fix errors, make small `latex_edit` steps, then build again with `wait`. When the build is clean, `latex_export_pdf` keeps the PDF in the document's folder; it waits for review where the user reviews changes. Leave the user's wording, commands and packages alone unless a fix needs them changed, and say what you changed.

A diagram becomes a figure with `diagram_to_latex_figure`: the KastenFlow app draws it as a PNG, the call keeps it in the document's figures folder and gives back the `\includegraphics` line, with the width you ask for. It needs the app open and both the Diagrams and the LaTeX plugins. `diagram_export` with format png keeps the same kind of picture in assets/.

## Slide decks

The same server offers the deck tools (`list_decks`, `get_deck`, `create_deck`,
`deck_from_note`, `update_elements` and the rest). The `kasten-slides` skill
teaches the loop of outlining, building, linting and fixing; this is what is
different in a vault.

- **Name a deck the way `list_decks` shows it**: by path
  (`projects/photo-organiser/decks/talk.deck`, `library/talk.deck`), or by its
  title or file name when only one deck has it. A new deck goes to the library,
  or to a project when you pass `project` (its folder name, as `list_notes`
  shows it). A deck is never replaced.
- **Start from what the user wrote.** `deck_from_note` makes a deck from a
  note (and from the notes it links to, with `include_linked`), or one deck
  of several notes with `notes`, a section slide opening each: its headings
  become slides, its lists the slides and its prose the speaker notes, with
  its pictures and the citation keys the `.bib` files know. Refine it with
  the other tools afterwards.
- **Lint after every batch.** Each change comes back with lint's problems on
  the slides it touched. Run `lint_deck`, fix what it reports by its hints,
  and only then tell the user you are done.
- **Your work is marked.** What you make or change in a deck gets a small star
  for the user until they accept it or edit it themselves. You cannot accept
  it or take the star off. Say which slides you changed so they know where to
  look.
- **Pictures live in `assets/`.** `add_asset` keeps one there (the same bytes
  are the same picture), `search_assets` finds them, and `place_image` puts
  one on a slide. `export` writes the PowerPoint file to `assets/`, and
  `import_pptx` reads a `.pptx` of the vault into a new deck, with its
  pictures, as one change.
- **A few more deck tools.** `move_slides` moves some slides (by id) to a
  position without listing all of them, `set_rich_text` writes a text box's
  words with marks Markdown cannot say (a colour, a size, a highlight, a
  link), `set_slide_steps` sets how many clicks a slide has, and
  `apply_deck_template` puts the look of another deck, such as one of the
  user's templates in `templates/slides/`, on a deck while every slide keeps its
  words. Templates are read, never changed, and a deck's edits wait for review
  like any other write in Review mode.
- **Rendering may not be available.** If `render_slide` or `render_grid` say
  so, rely on `lint_deck` and don't retry.
- Decks are text, so a change of the user's made a moment ago is kept: your
  change is applied to the deck as it is now. If the two cannot be put
  together, the tool says the deck changed since; read it again and redo the
  change.

## Diagrams

Flowcharts, architecture drawings and sketches are draw.io diagrams: a
`.drawio` file (uncompressed `mxfile` XML) with a `.drawio.svg` picture beside
it. **Draw them with the typed tools, not with XML**; the `kasten-diagrams`
skill has the whole method and the style catalogue. In short:
`diagram_new` (from a `spec`, a Mermaid flowchart or a `template`) lays a
diagram out; `diagram_describe` reads it; `diagram_edit` changes it with steps
(`add_node`, `add_edge`, `update`, `move`, `group`, `restyle`, `delete`,
`layout`, ...); `diagram_lint` and `diagram_preview` check it;
`diagram_find_shapes` looks icons up; `diagram_export` keeps an SVG in
`assets/`. `list_diagrams`, `get_diagram`, `create_diagram`, `update_diagram`
and `trash_diagram` also exist.

- **Name a diagram the way `list_diagrams` shows it**: by path
  (`projects/photo-organiser/diagrams/login-flow.drawio`) or by its title. A new
  one goes to the library, or to a project when you pass `project`. A diagram is
  never replaced: a name that is taken is numbered.
- **Read before you change.** `diagram_describe` gives ids, labels, kinds and
  places. Steps are applied to the diagram as it is when they run, so a change
  the user made a moment ago is kept. A layout that moves most of the boxes of
  a diagram the user arranged waits for review.
- **Raw XML is for files you were given.** `get_diagram` gives the XML;
  `create_diagram` and `update_diagram` take whole XML. With `update_diagram`,
  keep the `id` of every cell you do not mean to change: a change that takes
  more than 40% of the cells out (an id written again counts as taken out)
  waits for review. If the user changed the diagram meanwhile, theirs stays and
  yours is kept in a copy beside it (`status: "conflict"`, with its path).
- **The picture.** What you make or change is drawn with a simple built-in
  picture (a draft) at once; the diagram editor draws its own the next time
  the diagram is open, and the draft never replaces a picture the editor drew
  for the same version. Show a diagram in a page with `![[name.drawio]]` on a
  line of its own.
- `trash_diagram` always waits for the user.

## Guardrails you will meet

- A result with `"status": "pending_review"` means the change waits for the
  user as a proposal (id in `proposal`, the reason in `reason`). Tell the user
  briefly what is waiting and move on; don't retry the same change.
- `merge_notes` counts each note it moves to the trash.
- Reviews are triggered by removing more than 40% of a note, touching more
  than 25 notes in 10 minutes, more than 5 trashes in a session, full
  rewrites, tag schema changes and every template made or changed
  (`create_template`, `update_template`). Batch fewer, smaller changes.
- For decks: taking more than 3 slides out of decks in 10 minutes waits for
  review, even in a session the user trusts. Slides count when they are
  removed and when they are left with nothing on them (`delete_elements`
  on all of a slide's elements), and a batch with `replace_deck` counts every
  slide it puts something else in place of. Added up over your calls, not
  one call at a time: splitting a large removal into small ones is still a
  large removal. `trash_deck` always waits, and so does `trash_diagram`.
- Locked notes, hidden folders, writes over 200 KB (for a deck, what you
  sent, not the deck's size) and any other write to `templates/` are refused.
  Say so and suggest what the user could do; don't work around it.
- Pictures and files you add to `assets/` are refused past 10 MB each, 30 in
  10 minutes or 50 MB in 10 minutes (the user can change these in Settings →
  AI agents). A PowerPoint import that would go past one comes in not at all,
  and leaves nothing behind.
- Nothing is deleted: `trash_note` moves a note, with every sub-page
  inside it, to the trash with your `reason`, and the user can restore it.
  Each sub-page counts toward the trash limit. A project's page
  (`_project.md`) takes everything in the project's folder along, so
  trashing one always waits for the user, in every mode.
- Every write result carries your `session` id. If the user wants your work
  gone, they can run `kastenflow undo-session <id>` or use History in the app.

## From a terminal

An agent that has only a terminal uses the same tools through the `kasten`
command (`kastenflow` is the same program), and the same rules hold: the mode,
the limits, locked notes, review, and one session to undo.

```sh
kasten tools                          # the groups of tools
kasten tools merge two notes          # the tools for a task, with their arguments
kasten tool read_note note="Trip plan"
kasten tool append note="Trip plan" markdown="- [ ] Book the ferry"
kasten tool batch --json '{"ops": [...]}'   # or --json - to read it from the input
```

Say where the vault is with `--vault` or `KASTEN_VAULT`, and who you are with
`KASTEN_AGENT` (coding agents such as Claude Code and Codex are known without
it, and keep that name). Commands that decide for the user, such as `accept`, `trust` and `restore`,
are refused to an agent: ask the user.

## Setup (for the user)

The installed KastenFlow app is the MCP server (`kasten-app --mcp`). Settings →
AI agents in the app copies these lines with its full path. For Claude Desktop,
Cursor and Codex, `kasten-app --mcp --vault ~/Notes --setup cursor --write`
puts the entry into that app's own settings file and leaves the rest of it as
it is; `--setup cursor --remove` takes it out again.

```sh
# Claude Code, over stdio (the vault must keep history)
claude mcp add --scope user kasten -- kasten-app --mcp --vault ~/Notes

# Clients that connect by URL: http://127.0.0.1:7433/mcp with a bearer token
kasten-app --mcp --vault ~/Notes --http
# token: ~/Notes/.kasten/cache/mcp-token
```

A build from source can use `kasten-mcp` with the same arguments.

An agent with shell access can bypass MCP. Add deny rules for destructive
commands on the vault path (for example `rm`, `git reset`, `git push --force`
on `~/Notes`) in Claude Code's permission settings, and keep a protected git
remote as the backup (see the README).
