# Widgets

A widget is a small live block in a page: a clock, a counter, a list of the to-dos that are due, a
loan calculator. It needs no plugin and no AI.

- [Put a widget in a page](#put-a-widget-in-a-page)
- [Change a widget](#change-a-widget)
- [Ask for a block](#ask-for-a-block)
- [A widget on a slide](#a-widget-on-a-slide)
- [A widget as text](#a-widget-as-text)
- [The lines](#the-lines)
- [The parts](#the-parts)
- [Sums](#sums)

## Put a widget in a page

Type `/widget` to see them all, or the name of one, such as `/counter`, and press Enter. Move it by
its handle like any block, also into [columns](pages.md#columns).

A **button** does one thing when you press it: add a to-do, make a page from a template, write a
journal line, or tick or untick a whole list. It never presses itself, and the notice has **Undo**.

## Change a widget

- **Its values** change right in the page: plus and minus, a slider, a tick.
- **Its settings** open when you click beside its controls, or pick the block and press Enter.
  Every change shows at once.
- **Its lines** are under **Edit as text**, at the foot of the settings.

Ctrl+Z takes a change back. Quick changes one after the other, such as ten clicks on a counter, are
one step.

## Ask for a block

Type `/ask for a block` and say what you need: "a calculator for my loan", "a chart of my tasks this
month". The block shows as it is made, and **Add to page** keeps it. From then on it works without
AI and without the internet. The sparkle on a widget changes it the same way ("make it monthly").

An answer in the chat can hold a live block too, with **Add to page** under it. Settings → AI →
**Live blocks in answers** has the choice: **Automatic**, **Fewer** or **Off**.

## A widget on a slide

When a page becomes [slides](presenting.md), its widgets come along, in the slide's own colours. You use
one while you present: drag a slider, tick a box, and the sums follow. What you change there stays in
the show; the page and the slides keep their values. A slide saved as a file shows the widget as its text.

## A widget as text

The rest of this guide is for writing a widget by hand. A widget is a fenced block with the word
`widget`, so it stands in the page's Markdown and reads as text in every other editor.

````markdown
```widget
counter: Glasses of water
value: 3
goal: 8
```
````

Nothing in a widget is code. Opening a page with one changes nothing, reaches no network and needs no model.

## The lines

- The first line is the **part**: its kind, a colon and its title. A part without a title is the kind alone.
- The lines under it are its **settings**: a name, a colon and a value. A value is the rest of the line as it stands; it needs no quotation marks.
- A setting that can stand more than once (`row`, `option`, `step`, `zone`, `ask`) has a line for each.
- A part can hold parts. Each begins with `- `, and what belongs to it is two spaces further in.
- Kinds and names of settings may be written in capitals. Empty lines and lines that begin with `#` are kept and mean nothing.

````markdown
```widget
box: Loan calculator
- field: Amount
  value: 250000
  unit: €
- slider: Interest
  value: 3.5
  max: 12
  step: 0.1
  unit: %
- slider: Years
  value: 25
  min: 1
  max: 40
- sum: Monthly payment
  formula: payment(amount, interest / 100 / 12, years * 12)
  unit: €
  decimals: 2
```
````

A change to a value changes only that value's bytes. A setting that is not known is kept byte for byte, and the rest of the widget is drawn. A kind that is not known is kept and shown as its text, with a quiet note. The whole block is shown as text when it has no kind the app knows, is over 64 kB, or says `version: 2` or higher under its first line. No `version` means 1.

## The parts

| Part | What it is | Its settings |
|---|---|---|
| `clock` | The time, here or elsewhere | `zone` (`Tokyo = Asia/Tokyo`), `face` (figures, dial), `hours` (12, 24), `seconds`, `date` |
| `countdown` | The time to a day, or a timer to start | `to` (`2026-12-31` or `2026-12-31 18:00`), `timer` (`25m`, `1h 30m`), `done` |
| `counter` | A number with minus and plus | `value`, `step`, `goal`, `min`, `max`, `unit` |
| `progress` | A bar that fills up | `value`, `goal`, `unit`, or `from` (page, project) and `project` |
| `button` | One click that does one thing | `do` (add task, new page, journal line, tick list, untick list), `text`, `to`, `under`, `template`, `ask` |
| `list` | Tasks or pages that fit | a question, `sort`, `order`, `limit` |
| `number` | One number from tasks or pages | a question, `take`, `property`, `unit`, `decimals` |
| `habit` | Days as squares to tick | `done` (`2026-12-01, 2026-12-03..2026-12-06`), `weeks`, `goal` |
| `chart` | Bars, a line or a pie | rows or a question with `by`, `as` (bars, line, pie), `take`, `property`, `unit` |
| `box` | Parts under one another | |
| `columns` | Parts side by side | `widths` (`60/40`) |
| `tabs` | Parts one at a time | `open` |
| `text` | Words | `size` (small, normal, large), `more` |
| `table` | Rows and columns | rows or a question, `calc`, `total`, `sort`, `order`, `edit`, `limit`, `unit`, `decimals` |
| `slider` | A number to drag | `value`, `min`, `max`, `step`, `unit` |
| `choice` | One of a few | `option` (`Mile = 1.609`), `value`, `as` (buttons, menu) |
| `field` | A number, words or a day to type | `value`, `type` (number, text, day), `unit`, `hint` |
| `steps` | A list to tick off | `step`, `done` (`1, 3`), `numbered` |
| `sum` | A value worked out from the others | `formula`, `unit`, `decimals`, `note`, `size` |
| `form` | Fields for the properties of a tag; each answer becomes a page | `tag`, `ask` (one line for each, `author (required)`), `body`, `help` |

`yes` and `no` are the two values of `seconds`, `date`, `ask`, `edit`, `body` and `numbered`.

**A form** needs `tag`. It asks for the title first and, with `body: yes`, for the page's text last. A property the tag does not have stays in the lines, and the form says so. What is typed and not added yet is kept by the app, not in the page. See [Add pages with a form](databases.md#add-pages-with-a-form).

**Rows** are `columns: Month | Hours` and a `row: October | 12` for each, or `table: Expenses` for the first table under that heading of the page (`table: 2` for the second table of the page). A `|` inside a cell is written `\|`.

**A question** is asked of the vault each time the widget is shown: `show` (tasks, pages), `state` (open, done, all), `when` (any, overdue, today, tomorrow, this week, next 7 days, this month, last 7 days, last 30 days, no day), `tag`, `project`, `page` and `where` (`status = Doing`). `this` stands for the page's own project or the page itself.

## Sums

`field`, `slider`, `choice`, `counter`, `progress`, `number`, `steps` (how many are ticked), `table` and `sum` have a name that sums can use: their `name`, or their title in small letters with `_` for everything that is no letter or digit. “Interest rate” is `interest_rate`. A column of a table is `table.column`, such as `sum(items.price)`.

- `+ - * / % ^`, brackets, and `= != < <= > >=`, which give yes or no
- `min`, `max`, `sum`, `average`, `count`, over numbers or a column
- `round(x, 2)`, `floor`, `ceil`, `abs`, `sqrt`
- `if(a > b, a, b)`, `if_empty(x, 0)`
- `days_until(day)`, `days_since(day)`, as in the formulas of a database
- `payment(amount, rate, times)`: what is paid each time to pay back a loan, with the rate for each time

`calc` in a table is the same with the row's own columns: `calc: Score = cost * 3 + speed * 2`. A sum with something missing shows a dash and says what is missing.
