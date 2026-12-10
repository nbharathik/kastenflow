//! What `studio` with `kind: help` tells an agent: the rules of a Studio, what a page may call, the
//! style kit and how to work. Served on demand, so the server's instructions stay short.

pub(super) const HELP: &str = r#"# Studios

A Studio is a project whose page you write whole: plain html, css and js files that KastenFlow shows full view and runs in a sandbox, so you decide the design and what it shows of the user's notes. The kind is chosen when the Studio is made and never changes. An ordinary project cannot become one.

## Work in this order
1. `studio` kind `create` (title, optional starter `blank`, `tasks` or `notes`). Or use a Studio that is there: `list_projects` and `files`.
2. `files` to see the files, their hashes, the manifest, what is wrong, and the errors the page reported while it was open.
3. `write` the files. Each is made against the hash you read (leave `base_hash` out for a new file). Several files in one call are each their own change.
4. `lint`, fix what it says, then tell the user to open the Studio and press "Allow to run". Code runs only after the user allows exactly this code; any change you make asks again. You cannot allow it for them.
5. Read `files` again: the errors the page reported are there. Fix and repeat. Nothing is deleted; a file you replace stays in the history, and the user can undo your session.

## Files (paths inside the project's folder)
- `app/index.html` the page; `app/style.css`, `app/app.js`, more as you like; `app/manifest.json` is required.
- `apps/<name>/index.html` and its files: mini apps, listed in the manifest `apps`. They share the Studio's manifest.
- `data/<key>.json`: the page's own data (see `kasten.data`). Key: lower-case letters, digits, `-`, `_`.
- You write html, js, css, json, svg and txt, at most 2 MB a file and 10 MB in all. The user adds pictures. No other file types, no hidden names.
- Link files relatively (`style.css`, `app.js`). There is no network: no web addresses, no `fetch`, no web fonts, no CDN scripts. Everything is in the files.

## manifest.json
`{"name": "Open tasks", "version": 1, "bridge": 1, "reads": [{"project": "trip"}, {"folder": "inbox"}, {"tag": "task"}], "createNotesIn": ["trip"], "data": true, "apps": [{"name": "reading", "dir": "apps/reading"}]}`
- `reads`: what the page may see, each entry one of a project folder, a vault folder or a tag. Empty means it sees no notes. A note that is not listed answers "not found", as if it were not there.
- `createNotesIn`: project folders (or `inbox`) where it may make notes. `data`: whether it keeps data. Check it with `manifest` before you write it.

## The bridge: `kasten` in the page (every call returns a promise)
`kasten.list({project?, tag?, type?})`, `kasten.query({tag, filter?, sort?, limit?})`, `kasten.read(id)`, `kasten.search(q, limit?)`, `kasten.tasks({project?, tag?, done?})`, `kasten.project()` (this Studio: slug, title), `kasten.open(idOrPath)`, `kasten.watch(query, cb)`, `kasten.createNote({title, body?, tags?, project?})`, `kasten.data.get(key)`, `kasten.data.set(key, value)`, `kasten.theme()`, `kasten.onTheme(fn)`, `kasten.ready()`.
- Rows are `{id, path, title, type, project, tags, props, created, updated, excerpt}`; tasks are `{id, path, title, line, done, text, due}`.
- Not in this version: `journal`, `board`, `update`, `addTags`, `append`, `toggleTodo` (refused). Writes run as you would, under the project's agent mode: in Review a note or a data save waits for the user and the answer says `pending_review`.
- At most 50 calls a second; answers up to 2 MB. Keep a query live with `watch` instead of asking again.
- Errors the page throws are reported to the app; you read them with `files`.

## Style kit (use it or ignore it)
Load `<link rel="stylesheet" href="smart://kit/1/kit.css">` and `<script src="smart://kit/1/kit.js"></script>` before your own files. The page then follows the app's light and dark by itself (the kit sets `data-theme` on `<html>`). Use these variables, never fixed colours, so both themes work:
- Colours: `--color-canvas` (page), `--color-panel`, `--color-well`, `--color-raised` (cards), `--color-ink` (text), `--color-muted`, `--color-faint`, `--color-line`, `--color-line-strong`, `--color-accent`, `--color-on-accent`, `--color-soft`, `--color-hover`, `--color-danger`, `--color-success`, `--color-warning`, `--color-favourite`; chart series `--kit-series-1` to `--kit-series-8`.
- Type and space: `--font-sans`, `--font-mono`, `--text-11` `--text-12` `--text-13` `--text-14` `--text-16` `--text-20` `--text-24` `--text-28` `--text-40`, `--radius-sm`, `--radius-md`, `--radius-xl`, `--kit-gap`, `--kit-pad`, `--shadow-card`, `--shadow-hover`.
- Components: `kit.components.table`, `stat`, `bar`, `line`, `donut`, `sparkline`, `kanban`, `calendar`, `timeline`, `gallery`, `countdown` (load `smart://kit/1/components/<name>.js`; `kit-visual.css` for the last four). Helpers: `kit.h(tag, props, ...children)`, `kit.render`, `kit.dates`, `kit.format`.
- Good pages: one idea per screen, real headings and labels, buttons that are `<button>`, visible focus, contrast from the variables, an empty state and an error state (never a blank page), text built with `textContent`, never `innerHTML` with note text.
"#;
