# The smart kit (version 1)

Plain files a smart page loads from `smart://kit/1/`. No build step.

```html
<link rel="stylesheet" href="smart://kit/1/kit.css">
<script src="smart://kit/1/kit.js"></script>
<script src="smart://kit/1/lib/dom.js"></script>
<script src="smart://kit/1/lib/dates.js"></script>
<script src="smart://kit/1/lib/format.js"></script>
<script src="smart://kit/1/lib/keys.js"></script>
<script src="smart://kit/1/lib/ui.js"></script>
<!-- then only the components you use: -->
<script src="smart://kit/1/components/legend.js"></script>
<script src="smart://kit/1/components/charts.js"></script>
<script src="smart://kit/1/components/countdown.js"></script>
```

Load order: `kit.js`, `lib/dom.js`, then the other `lib/` files, then components
(`legend.js` before `charts.js`; `charts.js` before `stat.js` if tiles show trends).

## `kasten`: talking to the app

`window.kasten` exists in a smart page. Every call returns a promise.

| Call | Gives |
| --- | --- |
| `kasten.query({ tag, filter?, sort?, limit? })` or `kasten.query("tag")` | notes |
| `kasten.list({ project?, tag?, type? })` | notes |
| `kasten.read(id)` | one note with its text |
| `kasten.search(q, limit?)` | hits (`kasten.search({ q, limit })` also works) |
| `kasten.journal("2027-03-01")` (or a `Date`) | the day's journal page |
| `kasten.project()` | the page's project |
| `kasten.tasks({ project?, tag?, done? })` | tasks |
| `kasten.board(path)` | a board's cards |
| `kasten.watch(query, cb, onError?)` | calls `cb` with the notes now and after each change; returns a function that stops it |
| `kasten.open(idOrPath)` | opens a note or page in the app |
| `kasten.theme()` | `"light"` or `"dark"` |
| `kasten.resize(px)` | asks for a taller or shorter block |
| `kasten.log(...args)` | writes to the app's page log |
| `kasten.update({ id, props })`, `kasten.addTags({ id, tags })`, `kasten.createNote({ title, tags?, props?, body?, project? })`, `kasten.append({ id, md })`, `kasten.toggleTodo({ id, index })` (or `kasten.toggle(id, index)`) | changes a note (runs under the project's agent mode: it is done, or kept for review and the answer says `pending_review`) |
| `kasten.data.get(key)`, `kasten.data.set(key, value)` | a Studio's own data (JSON, key of lower-case letters, digits, `-`, `_`); Studios only, and the manifest must say `"data": true` |
| `kasten.ready()` | resolves `{ pageId, theme, view }` when the app has said hello |
| `kasten.settings`, `kasten.setting(key, fallback)` | the page's settings by key, as they are now; one of them, or `fallback` while it is unset or empty |
| `kasten.onSettings(fn)` | `fn(settings)` once they are known and on every change; returns a function that stops it |
| `kasten.onTheme(fn)` | `fn("light" \| "dark")` on every change; returns a function that stops it |

A failed call rejects with a `kit.KastenError`: `error.code` is `rate_limited`,
`too_large`, `refused`, `bad_request`, `not_found`, or (from the kit) `timeout`,
`closed`, `bad_response`. `error.retryable` is true for `rate_limited` and
`timeout`. Calls time out after 10 seconds. The app allows 50 calls a second, so
keep a query live with `watch` instead of asking again and again.

Errors the page throws (`error`, `unhandledrejection`, `console.error`) are sent
to the app on their own (at most 100 per load) and shown in the page's error log.

## Settings: what a person changes without the code

`smart.yaml` may declare up to 12 settings. The app shows them as fields beside the
page and tells the page the values, so a tag, a title or a colour need not be written
into `app.js`:

```yaml
settings:
  - { key: title, label: Title, type: text, default: My books }
  - { key: tag, label: Notes tagged, type: tag, default: book }
  - { key: color, label: Colour, type: color, default: green }
  - { key: shelf, label: Shelf, type: choice, options: [To read, Reading, Read], default: Reading }
  - { key: goal, label: Books a year, type: number, default: 12, min: 1, max: 200 }
  - { key: covers, label: Show covers, type: toggle, default: true }
  - { key: until, label: Until, type: date }
```

- Types: `text`, `number`, `tag` (without its #), `choice`, `toggle` (true or false), `date` (`2027-03-01`, or empty) and `color` (`accent`, `blue`, `green`, `amber`, `red`, `purple`, `teal`, `grey`).
- `<h1 data-setting="title">My books</h1>` shows the value of `title` and follows it; an empty one hides the element.
- A colour is also a CSS variable, `var(--setting-<key>)`. The setting called `color` becomes `var(--kit-accent)`, which the kit's bars, chart and calendar use; without it that is the app's accent.
- Settings are known a moment after the page starts, so read them in `kasten.onSettings`, not at the top of the script. `kit.ui.notes` below does this for you.

## A page around notes: `kit.ui`

`lib/ui.js` (with `kit-visual.css`) does what every page needs: it follows the notes
with the tag in the `tag` setting, says so while there are none, while they load and
when they can't be read, and keeps the block as tall as what it shows. The markup needs
`<div id="empty" hidden></div>` and `<div id="content" hidden></div>`:

```js
kit.ui.notes({
  tag: "book", // until the setting says another
  usable: (note) => !!kit.ui.prop(note, "author"), // optional: leave some out
  empty: {
    title: "No books yet",
    text: (tag) => "Tag a note #" + tag + ", or add the first one here.",
    add: { label: "Title", example: "A good book", button: "Add book", props: { status: "To read" } },
  },
  draw(notes, page) {
    kit.render(document.getElementById("content"), [
      notes.map((n) => kit.h("p", { key: n.id }, n.title)),
      page.addView({ label: "Add a book" }),
    ]);
  },
});
```

- `page.notes`, `page.tag`, `page.settings`, `page.redraw()`.
- `page.update(note, { status: "Read" })` shows the change at once and takes it back, saying why, when it was refused or kept for review.
- `page.create({ title, props?, body? })` makes a note with the page's tag; `page.addView({ label, props?, date? })` is a line to type one in.
- `always: (settings) => true` draws with no notes too; `sort: (a, b) => n` orders them.
- On their own: `kit.ui.prop(note, key, fallback)`, `kit.ui.open(id)`, `kit.ui.save(promise, "Could not …")` (gives `"done"`, `"waiting"` or `"failed"` and tells the person), `kit.ui.say(text)`, `kit.ui.state(element, content)` (`loading()`, `empty(title, text)`, `error(error, retry)`, `ready()`), `kit.ui.meterView(ratio, label)`, `kit.ui.fit()`.
- A page's frame sends no forms: use a button and the Enter key, as `addView` does. An Escape the page does not use (`preventDefault`) gives the focus back to the app.

## Helpers

- `kit.h(tag, props, ...children)`: describe elements (`"div.card#id"`), `kit.render(container, view)` draws them touching only what changed, `kit.mount(container, viewFn, state)` re-draws on `api.set(patch)`.
- `kit.dates`: `daysUntil`, `daysUntilAoE`, `aoeInstant`, `aoeRemaining`, `describeDays`, `formatDate`, `dateInfo`, `addDays`, `isoDate`, `parseDate`, `compareDates`, `daysInMonth`.
- `kit.format`: `number`, `compact`, `percent`, `signed`, `plural`, `truncate`, `seriesColor`.
- `kit.moreView(shown, total, onMore)`: the "Show all" button under a list that was cut short.
- `kit.keys`: `roving`, `onKeys`, `trapFocus`, `announce`. `kit.reducedMotion()`.
- `kit.components`: every component by name; `kit.defineComponent(name, def)` adds one.

## Components

Every component is `kit.components.<name>(target, options)` and returns
`{ el, update(data), setOptions(patch), redraw(), destroy() }`. Give it `data`,
or `watch` (a query; the notes arrive as the data, through `map` if you pass
one). `label` is its accessible name, `empty` the text for no data. Pages:
`countdown`, `gallery`, `table`, `stat`, `legend`, `bar`, `line`, `donut`, `sparkline`,
`timeline`, `kanban`, `calendar`, `map`. The last four also need
`<link rel="stylesheet" href="smart://kit/1/kit-visual.css">` after `kit.css`; the
map needs `components/map.js` and then `data/world-110m.js`.

## Example

```js
const app = document.getElementById("app");
kit.render(app, kit.h("p", {}, "Hello from the kit, version " + kit.version));
```
