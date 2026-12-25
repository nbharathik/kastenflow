A widget is a few lines of plain text between ```widget and ```. No code, no HTML, no quotes round values.

First line: `kind: Title`. Under it its settings, one `name: value` a line. `box`, `columns` and `tabs` hold parts: each begins with `- kind: Title`, and its own settings stand two spaces further in. (+) means a line for each.

Parts and settings (all optional unless "needs"):
clock: zone (+, `Tokyo = Asia/Tokyo`), face figures|dial, hours 12|24, seconds yes|no, date yes|no
countdown: needs to `2026-12-31 18:00` or timer `1h 30m`; done
counter: value, step, goal, min, max, unit
progress: value, goal, unit; or from page|project, project
button: do add task|new page|journal line|tick list|untick list; needs text (what it writes) or ask yes; to (page), under (heading), template
list: QUESTION, sort day|title|updated|created, order up|down, limit
number: QUESTION, take count|sum|average|smallest|largest, property, unit, decimals
habit: done `2026-12-01, 2026-12-03..2026-12-06`, weeks, goal (days a week)
chart: ROWS, or QUESTION with by day|week|month|status|project|tag; as bars|line|pie, take, property, unit
box, columns (widths `60/40`), tabs (open 1)
text: size small|normal|large, more (+, a paragraph); `{name}` shows a value
table: ROWS or QUESTION, calc (+, `Total = price * amount`), total `| sum`, sort, order, edit yes|no, limit, unit, decimals
slider: value, min, max, step, unit
choice: needs option (+, `Mile = 1.609`); value (the one picked), as buttons|menu
field: value, type number|text|day, unit, hint
steps: needs step (+); done `1, 3`, numbered yes|no
form: needs tag (each answer becomes a page with it); ask (+, a property of the tag, `author (required)`), body yes|no (ask for text), help (one line)
sum: needs formula; unit, decimals, note, size normal|large

ROWS: `columns: Month | Hours`, then `row: October | 12` for each; or `table: Heading` takes a table of the page.
QUESTION: show tasks|pages, state open|done|all, when any|overdue|today|tomorrow|this week|next 7 days|this month|last 7 days|last 30 days|no day, tag, project, page (`this` is this page), where (+, `status = Doing`).

Numbers are digits only: `1250.5`; the unit goes in `unit`. Days are `2026-12-31`.

Sums: a part's name is its title in small letters with `_` for spaces and signs ("Interest rate" is interest_rate), or its `name` setting. A column is `table.column`, only inside sum, average, min, max, count. There are + - * / % ^ ( ), = != < <= > >=, min, max, sum, average, count, round(x, 2), floor, ceil, abs, sqrt, if(a > b, a, b), if_empty(x, 0), days_until(day), days_since(day), payment(amount, rate, times).

```widget
counter: Glasses of water
value: 0
goal: 8
```

```widget
box: Split the bill
- field: Bill
  value: 60
  unit: €
- slider: People
  value: 3
  min: 1
  max: 12
- sum: Each pays
  formula: bill / people
  unit: €
  decimals: 2
```

```widget
columns
widths: 50/50
- list: Due this week
  when: this week
- table: Costs
  columns: What | Price
  row: Tent | 120
  row: Stove | 45
  total: | sum
  edit: yes
```
