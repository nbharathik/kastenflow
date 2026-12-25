---
name: kasten-slides
description: Build, edit and check slide decks (.deck files, exportable to PowerPoint) through the KastenFlow Slides MCP server - turn an outline into a deck, add diagrams, pictures, code, formulas and step-by-step reveals, lint for layout problems, and export. Use when the user asks for a talk, presentation, slides, a deck, or a PowerPoint file.
---

# Making slide decks with KastenFlow Slides

A deck is one `.deck` file: a theme, and slides made of elements (text, shapes,
connectors, pictures, tables, code, formulas ...) on a 960 by 540 canvas. You
build it with the `slides` MCP tools. Each tool applies the same operations the
editor uses, saves at once (a person with the deck open sees it change) and
reports what is wrong with the slides it touched. Nothing you do deletes:
removed slides are kept as a copy in `.trash/`, and a deck is put there, not
unlinked.

## Connecting

The server is the `slides` program serving a folder of decks:

```json
{ "mcpServers": { "slides": { "command": "slides", "args": ["mcp", "--folder", "/path/to/decks"] } } }
```

With Claude Code: `claude mcp add slides -- slides mcp --folder ~/decks`. Inside
KastenFlow the same tools are offered for the decks of the vault: when you see only
`find_tools` and `use_tool`, call `find_tools` with `slides` for them, and use them
through `use_tool`. If there is neither, say so and stop; do not write `.deck` files by hand.

When it connects, the server sends the deck conventions and the order of work, and
`slides_help` gives each element's fields and the lint rules. They are the authority;
this is the short version. A slides skill
the person keeps themselves (the `skills` tool, in KastenFlow) comes before this one.

## The workflow

1. **Outline first.** The one thing the audience should take away, then a slide for
   each step of getting there. A title says it as a sentence ("Retrieval cuts
   hallucinations"), not as a topic ("Results"): read down, the titles are the talk.
2. **Choose what shows it.** For each slide: a real picture, a chart with its message as
   the title, a table, a simple drawing, or a design. Bullets are what is left.
3. **Build.** `build_deck` takes one spec: for each slide its `slots` (title, body ...)
   and one of `design` with `items`, `table`, `chart` or `image`, plus `notes`. Say what
   is on the slide, never where; leave `layout` out and it is chosen from the content.
   `create_deck` does the same from a Markdown outline (`# Deck title`, `## Slide title`,
   `Notes:`). Inside KastenFlow, `deck_from_note` starts from a note.
4. **Look.** Both answer with a small picture of every slide and what lint found. Look at
   each slide: empty, crowded, cut off, the same as the one before? `render_grid` draws
   them again, `render_slide` one (with `elements`, before you write), `render_diff` one
   before and after. The open KastenFlow app draws them in its own window; elsewhere
   Chrome, Chromium or Edge does. Where nothing draws, lint is your eyes: say so.
5. **Mend** with the tools below (`get_deck` gives the ids), then `lint_deck` and look
   again. Finish with no errors and no warnings you cannot defend.
6. **`export`** when a file is wanted: `pptx`, `markdown` or `png`. It never writes over
   another file; the answer says where it went and what could not be written exactly.

## Design rules

- **One idea to a slide**, at most 60 words. If it needs more, split it, or move the
  detail into the speaker notes: what is said goes in notes, what is seen on the slide.
- **Never the same kind of slide three times in a row**, and never a deck of bullets.
- **One theme, few colours**: `accent1` for what matters, `text1`, `text2` and `bg2` for
  the rest. Theme colour names, not hex, so a theme change works.
- **No decoration**: no icons for show, no gradients, no row of numbered cards, no em dashes.
- **Type of 14 pt or more**, 24 units of margin. Never shrink text to fit; say less.
- **Diagrams, not bullets with arrows.** `add_diagram` lays them out;
  `place_diagram` places a draw.io diagram of the vault.
- **Every picture has alt text; every figure has a source** (`citation`, BibTeX keys).
- **Build up** a hard idea with steps (`set_steps`), and only then.

## Designs

`design` in `build_deck`, `add_part` in a batch, or `<!-- layout: steps -->` in an outline:

| Design | Entries (`title`, `text`) | For |
| --- | --- | --- |
| `agenda` | up to 8 | the parts of the talk |
| `steps` | up to 5 | an order: first, then, last |
| `timeline` | up to 6, a date each | what happened when |
| `comparison` | 3, a line for each point | two or three things side by side |
| `two-by-two` | up to 4 | four fields around a cross |
| `team` | up to 5 | people and roles |
| `quote` | 1, who said it as `text` | somebody's words |
| `key-number` | 1, what it counts as `text` | one figure that matters |

`rearrange_slide` (in a batch) gives a slide that is there another look with the same
words: steps, timeline, comparison, two-by-two, columns, table, key-number, quote,
picture-right, picture-left, picture-large or picture-full.

## Tools by job

Look:
- `list_decks`, `get_deck` (start here), `get_slide` (one slide in full), `get_outline`
  (the deck as Markdown), `list_layouts` (the slots of each layout; one marked
  `custom` was made by the deck's owner, so prefer it when it fits), `get_theme`,
  `search_assets` (pictures in `assets/`), `render_slide` (a slide as a picture;
  `step` draws it at a click) and `render_grid` (every slide in one picture).

Make and arrange:
- `build_deck`, `create_deck`, `add_slide` (layout plus `content` by slot role, in Markdown),
  `duplicate_slide`, `delete_slides`, `reorder_slides` (every slide's new order),
  `move_slides` (a few slides, by id, to a position: `to` counts among the slides
  that stay, 0 is the start), `apply_layout`,
  `apply_theme` (Light, Dark, Classic, Warm Paper, Academic, Lecture, Modern, Minimal,
  Bold, Report), `apply_deck_template` (the look of another deck, named in `template`,
  such as one of the person's; `resize` also takes its page size),
  `edit_theme`, `set_title`, `set_present` (slide
  numbers on or off, a new deck has them off; `transition` is how every slide
  arrives that names none), `set_page_size` (`16:9`, `16:10`, `4:3`, `1:1` or a `w`
  and `h` in units of 1/96 inch: refits every slide and the theme), `set_notes`,
  `set_background`, `set_slide_flags` (hidden, backup).

Fill a slide:
- `set_text` (Markdown: `**bold**`, `` `code` ``, `$latex$`, `- bullets`),
  `set_rich_text` (all the words of a text box as paragraphs of runs, for marks
  Markdown cannot say: a colour, a size, a highlight, a font, a link; it replaces
  every word, so say all of them),
  `format_paragraphs` (change the list, marker style, number to start at, marker
  size and colour, alignment, spacing and indents of some or all paragraphs of a
  box), `add_diagram`,
  `place_image` (keeps proportions; `placeholder`, `box` or `auto`),
  `place_animation` (a small program people step through and change live, for
  something that changes, a process with steps or a quantity to play with; one or
  two in a talk, and a plain picture for a photo, one fact or a list; the skill
  `kasten-animations` says how to write one; `animation` puts one on a page), `add_elements`
  (any element, including the composites), `patch_elements`, `transform_elements`
  (move, resize, rotate), `align_elements`, `distribute_elements`, `group_elements`,
  `reorder_elements`, `delete_elements`, `replace_all`.
- Composites are single elements that draw as ordinary shapes, so they export: `code`,
  `math`, `chat`, `citation`, `embed`, `video` and more; `slides_help` has their fields.

Time and motion:
- `set_steps` with a `recipe`: `reveal` (things appear one by one), `walkthrough`
  (each highlighted in turn), `spotlight`; or explicit `states`. `set_slide_steps`
  only sets how many clicks a slide has (0 to 50) and leaves the elements as
  they are. `set_transition`,
  and `set_morph` after `duplicate_slide` for a slide that glides from the last.

Batches and files:
- `update_elements` applies several operations as one step (all or none; one undo).
  Later operations can use what earlier ones returned: `"$1.slide"`,
  `"$1.elements.body"`.
- `set_chart_data` (numbers into a chart), `replace_asset` (a picture swapped everywhere),
  `set_notes_bulk` (the notes of many slides).
- `add_asset` (base64 bytes, or a path inside the folder), `import_pptx`, `export`,
  `trash_deck`.

## Recipes

A diagram slide, in one call:

```json
{ "operations": [
  { "op": "add_slide", "input": { "layout": "title-only", "content": { "title": "The model asks, the host runs" } } },
  { "op": "add_diagram", "input": { "slide": "$1.slide", "direction": "leftToRight",
      "nodes": [ { "id": "m", "label": "Model" }, { "id": "h", "label": "Host", "emphasis": true }, { "id": "t", "label": "Tool" } ],
      "edges": [ { "from": "m", "to": "h", "label": "call" }, { "from": "h", "to": "t" }, { "from": "t", "to": "m", "label": "result" } ] } },
  { "op": "set_notes", "input": { "slide": "$1.slide", "notes": "Walk the loop once, slowly." } }
] }
```

A figure with its source: `add_asset`, then `place_image` with `alt`, then
`add_elements` with a `citation` element (`keys`) in the bottom strip.

A change over time (before/after, a moving diagram): `duplicate_slide`, change the
copy, `set_morph` on it. Shapes that keep their ids glide.

## Reading lint

`lint_deck` answers worst first: `error`, `warning`, `info`, each with the slide, the
element, the rule and the fix. Every write tool also reports the problems on the
slides it changed, so you often see them before you ask.

- **text-overflow** is measured with a browser when the machine has Chrome or
  Chromium, and estimated from the words when it has none; the answer says which.
  Either way, make the box bigger or the text shorter.
- **empty-placeholder**: fill the slot or delete the box; empty slots show nothing.
- **overlap** and **off-slide**: move or resize; a shape that holds text is not an
  overlap. Name a box `bleed` if it is meant to run off the edge.
- **contrast**: change the colour or the fill behind it; do not lower the bar.
- **half-empty**, **same-layout**, **only-bullets**, **repeats-title**: the deck is dull.
  Use a design, a picture or a chart, or merge two thin slides.
- **Not checked** lines at the end name rules that could not run (for example
  citation keys when there is no `.bib` beside the decks). Tell the person.

## Common mistakes

- Placing boxes by hand where a design, a table, a chart or `add_diagram` would do.
- Editing after the person changed the deck. Every answer carries the deck's `hash`;
  if the deck moved on, your change is saved as a copy beside it and you are told.
  Read the deck again, look at what changed, repeat the change if it still applies.

## Finishing

Before you say it is done: `lint_deck` shows no errors; you have looked at every slide
where you can; the notes carry what will be said; any file asked for is exported and you
have said where it is. If you could not check something, say what.
