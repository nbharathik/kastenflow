---
name: kasten-smart-pages
description: Build live dashboards, trackers, maps, timelines, calendars, boards and galleries in the user's KastenFlow vault as smart pages (a small folder of HTML and JavaScript that reads the user's notes) with the kasten MCP server's smart_create, smart_check, smart_render, smart_read, smart_edit and smart_write_file tools and the page kit. Use when asked for a dashboard, tracker, status board, deadline countdown, map of places, timeline or gallery that should stay current as notes change.
---

# Making smart pages

A smart page is a folder of code that the app runs as a live page: `smart.yaml`, `index.html`, `app.js` and any other files it needs. It shows the user's notes as numbers, charts, boards, maps and timelines, and it changes when a note changes. The full reference and three finished pages are the resource `kasten://smart/kit`; the same three pages are in this skill's `examples/` folder.

If the smart tools are not in your list, `find_tools` with `smart` shows them and `use_tool` calls them.

## Are smart pages on?

Smart pages are a plugin the user turns on, for the vault or for one project, and they start off. While they are off the smart tools are not there, and the one smart tool you have is `request_smart_pages`: give a short reason, and a project if you need them only there. It turns nothing on; the request waits for the user in every mode, and only they can accept it. Ask once, say what you asked for, and go on with a normal page until you are told they are on. A refusal that says smart pages are off for a project means the same.

## Widget, smart page, Studio or normal page?

- **Widget:** one small thing in a page, such as a counter, a small chart, a button or a short list. It has no code and needs no permission. The user adds it from the block menu; tell them which one instead of writing code for it.
- **Smart page:** a dashboard, a tracker, a status board, a deadline countdown, a map, a timeline, a calendar, a gallery. Anything that is a view of many notes and should stay current, as a page of its own or as a block in another page.
- **Studio:** a whole project that is an app, with several screens and data of its own (the `studio` tool). Too much for one block in a page.
- **Normal page:** prose, meeting notes, an essay, a plan. Write those with `create_note` and `edit_page`.
- **The data always lives in notes.** Never write dates, places, names or statuses into the HTML or JavaScript. The page reads notes by tag, so the user edits a note and the page follows. If the notes do not exist yet, make them first (a `batch` of `create_note` with `add_tags` and `update_props`) and give the tag a schema with `update_tag_schema` so the properties are typed.
- **The page has no network.** No web address, `fetch`, `XMLHttpRequest`, WebSocket, CDN script, web font or remote picture. It can use only its own folder and the kit at `smart://kit/1/`. If a picture is needed, it has to be a file the user put in the page's folder.

## The order of work

1. **Look at the notes.** `query_tag` shows the notes of the tag and the properties they really have. Use those property names; if there are none yet, say so and make a few notes with the properties the page needs.
2. **Start from the nearest example.** Conference tracker (dates, places, deadlines), reading dashboard (statuses and counts), project status board (a board, what is due, a table). Copy its three files and change the tag, the properties and the components.
3. **Make the page in one call.** `smart_create` takes a `title`, the `files` (each `{ path, content }`: `index.html`, `app.js`, optionally your own `smart.yaml`) and, instead of your own `smart.yaml`, `queries` and `views`. Add `settings` for what the user may want to change (see below). Give it a project when the page belongs to one. To show it in a page the user already has, give `into` that page and, if it matters where, `after` a heading (it goes under it) or the text of a block (it goes after it): both are one change and one undo. A locked page is refused. In Review mode the page waits for the user; say so and stop.
4. **Check.** `smart_check` lists problems by file and line: network use, unclosed tags, files that are not there, queries for a tag or property that does not exist, settings the code uses and `smart.yaml` does not declare. Fix every error, then check again. It does not run the page.
5. **Look.** `smart_render` runs the page where it can reach nothing and gives a picture, the text that stood on it and its errors. Read the text and the errors first, then look at the picture: is anything cut off, empty or hard to read? Try `width: 380` and `theme: "dark"` too. It presses nothing, so say which buttons you did not try. If it answers `drawn: false`, read the reason: code that never stops is yours to fix; where there is no browser, say you have not seen the page. `smart_read` has the errors the app saw after the user opened it.
6. **Change a file.** `smart_edit` takes the `page`, the `file`, the `base_hash` from `smart_read` and `steps` (`replace` text that is in the file exactly once, or `rewrite`). All steps are made or none. If you are told the file changed since you read it, read it again. `smart_write_file` replaces or adds a whole file (an existing file needs its hash), and `smart_delete_file` moves a file to the trash. When a page the user already allowed to run gets new code from you, it waits until they allow it again: tell them.

## The files

`smart.yaml` names the page and its queries:

```yaml
version: 1
title: Reading dashboard
kit: "1"
queries:
  reading:
    tag: reading
size:
  height: 900
```

`index.html` links the kit (the stylesheet, then `kit.js`, then `lib/dom.js`, `lib/dates.js`, `lib/format.js`, `lib/keys.js`, then only the components used) and then `app.js`. Add `kit-visual.css` for `timeline`, `kanban`, `calendar` and `map`; `legend.js` before `charts.js` before `stat.js`; for a map `components/map.js` and then `data/world-110m.js`. Every page has an empty message and a visible error message, a heading, and a `label` on every component.

`app.js` makes the components once and updates them when notes arrive:

```js
const board = kit.components.kanban("#board", {
  label: "Reading list",
  columns: ["To read", "Reading", "Done"],
  data: [],
  onMove: (item, status) => kasten.update({ id: item.id, props: { status } }),
});

kasten.watch(
  { tag: "reading" },
  (notes) => board.update(notes.map((n) => ({ id: n.id, title: n.title, status: n.props.status }))),
  (err) => kasten.log("could not read", err.message),
);
```

## Settings: what the user changes without code

Whatever the user is likely to want different (the title, the tag, a colour, a goal) is a setting, not a value in `app.js`. Declare at most 12, in `smart_create`'s `settings` or in `smart.yaml`:

```yaml
settings:
  - { key: title, label: Title, type: text, default: My books }
  - { key: tag, label: Notes tagged, type: tag, default: reading }
  - { key: goal, label: Books this year, type: number, default: 20, min: 1 }
```

Types: `text`, `number` (`min`, `max`), `color` (accent, blue, green, amber, red, purple, teal, grey), `tag`, `choice` (`options`), `toggle`, `date`. An element with `data-setting="title"` shows the value by itself, and a colour is `var(--setting-<key>)`. In code use `kasten.onSettings((settings) => ...)`, which runs once they are known and on every change, or `kasten.setting(key, fallback)`. The values the user chose are in `data/settings.json`: read them with `smart_read`, and leave that file alone unless asked.

## What a page can ask the app

Every call returns a promise: `kasten.watch(query, onNotes, onError)` (keeps a query live and returns a function that stops it), `kasten.query({ tag, filter, sort, limit })`, `kasten.list`, `kasten.read(id)`, `kasten.search(text, limit)`, `kasten.journal(date)`, `kasten.project()`, `kasten.tasks`, `kasten.board(path)`, `kasten.open(idOrPath)`, `kasten.theme()`, `kasten.resize(px)` and `kasten.log(...)`. A page changes notes only with `kasten.update({ id, props })`, `kasten.addTags({ id, tags })`, `kasten.createNote({ title, tags, props, body })`, `kasten.append({ id, md })` and `kasten.toggleTodo({ id, index })`: they run under the project's agent mode, and the answer is `{ status: "done", result }` or `{ status: "pending_review", proposal, reason }`. Each call takes one object, not several arguments (`kasten.toggle(id, index)` is the one short form). A failed call rejects with a `kit.KastenError` whose `code` says why.

## Components and their data

Each is `kit.components.<name>(target, { label, data, empty })` and returns an object with `update(data)`.

| Component | Data |
| --- | --- |
| `stat` | `[{ label, value, delta?, hint?, spark? }]` |
| `table` | `[{ id, ...columns }]` with `columns` |
| `bar`, `donut`, `line`, `sparkline` | `[{ label, value }]` |
| `kanban` | `[{ id, title, status, note?, tags? }]` with `columns` and `onMove` |
| `timeline` | `[{ id, title, lane?, date or start + end, announced? }]` |
| `calendar` | `[{ id, title, date, end? }]` |
| `countdown` | `[{ id, title, date, note?, announced?, aoe? }]` |
| `map` | `{ pins: [{ id, label, lat, lon, note? }], highlight: [] }` |
| `gallery` | `[{ id, src, title?, caption? }]` |

The helpers: `kit.dates` (`daysUntil`, `dateInfo`, `formatDate`, `isoDate`, `compareDates`, `addDays`), `kit.format` (`number`, `percent`, `plural`, `truncate`) and `kit.h` with `kit.render` for small views of your own. `kasten://smart/kit` has every option.

## Habits that make a page good

- **Read, then draw.** Turn notes into the component's data in one `render(notes)` function, and show the empty message when there are none.
- **Estimates are marked.** If a date is not final (a property such as an estimate flag), pass `announced: false` rather than hiding it.
- **Work with both themes and the keyboard.** Use the kit's stylesheet and components and no colours of your own; give every component a `label`.
- **Small and plain.** One page, a few components, no libraries. Prefer the kit over hand-drawn markup.
- **Say what you saw.** Tell the user what you built, which tag, properties and settings it has, whether you saw a picture of it, and what you did not try.

## The three examples

- `examples/conference-tracker`: tag `conference`; countdown tiles, a map, a pipeline and venue cards from `paper_deadline`, `abstract_deadline`, `lat` and `lon`.
- `examples/reading-dashboard`: tag `reading`; numbers, a board that moves a book between columns by changing its note, and a chart.
- `examples/project-status-board`: tag `task`; what is due next, a board and a table.

Each has `smart.yaml`, `index.html` and `app.js`. Use them as they are with `smart_create` once the notes have the properties they read.
