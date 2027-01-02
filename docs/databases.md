# Tables and databases

A tag can be a database. The pages with the tag are its rows, and the tag says which properties
they have, such as a status, a date or a number. You can look at the same pages as a table, a
board, a list, a gallery, a calendar, a timeline or a chart.

- [Make a database](#make-a-database)
- [The bar over a view](#the-bar-over-a-view)
- [Keys in lists](#keys-in-lists)
- [Sort, filter and display](#sort-filter-and-display)
- [Lists, galleries and boards](#lists-galleries-and-boards)
- [Group rows and calculate](#group-rows-and-calculate)
- [Select rows and change many at once](#select-rows-and-change-many-at-once)
- [Put rows in your own order](#put-rows-in-your-own-order)
- [Add pages with a form](#add-pages-with-a-form)
- [Sub-items](#sub-items)
- [The calendar and the timeline](#the-calendar-and-the-timeline)
- [Charts](#charts)
- [Show a database in a page](#show-a-database-in-a-page)
- [Several pages as a view](#several-pages-as-a-view)
- [A project's views in a page](#a-projects-views-in-a-page)
- [Turn a table in a page into a database](#turn-a-table-in-a-page-into-a-database)
- [Paste from a spreadsheet](#paste-from-a-spreadsheet)
- [Rename, retype and undo](#rename-retype-and-undo)
- [Formula properties](#formula-properties)

## Make a database

1. Open **Tags** (`G` and then `D`, or **All views** at the foot of the sidebar), press
   **New tag** and type a name, such as *books*.
2. Press the **+** after the last column to add a property: a number, a date, a choice and so on.
3. Press **New** to make a page with the tag. It opens beside the view, ready for its title.

Pages you have already join when they get the tag. Drag them onto the database from the sidebar or
**All notes**, or choose **More** → **Add existing pages…**. They stay where they are, and one
**Undo** takes the tag off again. Dropped on a board's column or in a group, they get its value too.

![A table of papers with their status, venue and deadline, the view tabs above it and the Filter, Search, Properties, More and New buttons at the right](screenshots/database-table.webp)

## The bar over a view

One bar holds the views as tabs and, at its right, **Filter**, **Search in this view** (`/`),
**Properties**, **More** and **New**.

- **Views:** **+** adds one. A tab's menu has **Rename**, **Duplicate**, **Show as** and **Delete
  view**. Drag a tab to change the order.
- **Properties** says what this view shows and in which order. **Edit properties…** there opens the
  full editor. Each view keeps its own choice.
- **More** has the settings that fit the kind of view: sorting, grouping, the look of the cards,
  the layout of a table, the dates of a calendar.
- **Chips** under the bar show the filters, sorts and grouping that are on. Click one to change
  it. **Clear** takes them all off.

## Keys in lists

The same keys work in every list, table, gallery and board of pages. They act once the list has
the focus: click in it, or press Tab until you are there.

| Key | What it does |
| --- | --- |
| `↑` `↓`, or `K` `J` | Move (also `←` `→` in a gallery or a board) |
| `Enter` | Open; with `Ctrl` in a tab |
| `Space` | Open beside the list, and the page follows as you move. Held down, it is only a glance. In a list of to-dos it ticks |
| `→` `←` | Open beside and close; on a group's header, unfold and fold |
| `X`, `Ctrl+Space` | Pick, or let go of, one |
| `Shift+↑` `Shift+↓` | Pick a run |
| `Ctrl+A` | Pick all in sight |
| `Esc` | Let go of what is picked, then close the page beside |
| `C` | Make a new one |
| `/` | Filter |
| `S` `D` `M` `T` `Del` | Status, date, move, tag, and Move to Trash: for what is picked, or for the row you are on |
| `Ctrl+K` | Everything that can be done with it |

In a table, the arrows move from cell to cell, and the letters and `Space` act on a row only in
the title column. In any other cell, typing changes the value, and `Ctrl+Space` picks the row.

To keep letters from doing things by accident, turn off **Single-letter keys** in Settings →
Keyboard shortcuts. A letter then jumps to a name that starts with it.

## Sort, filter and display

- **Filter:** press **Filter** and choose a property, a condition and a value. A day can be typed
  ("next friday") or be a word that moves with today, such as *This week*, *Next 7 days* or
  *Overdue*.
- **All or any:** with two or more filters, **Match all** switches to **Match any**.
- **Sort by several things:** each sort is a chip. Drag a chip, or press **Alt+arrow** on it, to
  change which comes first.
- **A filter that can never find anything** says why, for example that its option is gone.
- **A new page** takes the values the filters ask for. When it still does not match, it stays in
  sight until you leave the view.
- **Layout** in **More** has **Wrap cells**, **Freeze the title column**, **Show calculations** and
  the row height, **Comfortable** or **Compact**.
- **Entries shown** in **More** is how many entries a view shows at first: 5, 10, 15, 25, 50, 100
  or all. In a grouped view and on a board it counts in each group. **Show more** under the view
  brings the next ones. A database in a page has a number of its own and starts with 15.

A column's menu sorts by it, moves it or hides it, and for a choice it has **Options**, where you
rename, reorder or remove them.

## Lists, galleries and boards

- **Several new pages in a row:** in a list or a gallery, press `C` or use **New** at the end.
  Enter makes the page and the field stays for the next one. Several pasted lines make one page
  each.
- **Groups:** a list and a gallery can be grouped like a table. Drag a page into another group to
  give it that group's value.
- **Gallery:** **More** has **Card preview** (the cover, the first lines or nothing) and **Card
  size**.
- **Board:** drag a card to another column, or press **Alt+←/→**. **Alt+↑/↓** moves it within the
  column when the view has no sort. Picked cards move together. **New column**,
  after the last one, adds an option to the property. A column's menu has **Hide empty columns**,
  **Group by** and **Colour by**.
- When the tag has nothing to make columns from, **Add a Status** makes a property with Todo, Doing
  and Done.

## Group rows and calculate

- **Group** with **More** → **Group by**, or a column's menu → **Group by this column**. It works
  for a choice, a checkbox, a date or a relation. Rows without a value come last, under "No status" (or the name of that property). A row with
  several values stands under its first.
- **Fold a group** with a click on its header. A right-click there has **Collapse all groups**.
- **Calculate** with a column's menu → **Calculate**. A row at the foot of the table, and in each
  group's header, shows one value for the column, such as a count, a sum or the latest date. Click
  the value to choose another. It covers the rows the filters show.

## Select rows and change many at once

Choose **Select** in a row's menu, or press `X` on it (in a table, on its title cell;
`Ctrl+Space` works in any cell). Every row then shows a checkbox until you press `Esc`.
**Shift+click** picks a run, and **Pick all** on the bar takes the rest. A row that a filter hides
is not picked.

| Button | Key | What it does |
| --- | --- | --- |
| **Put in a view** | | Puts the pages in a [view in a page](#several-pages-as-a-view) |
| **Status** | `S` | Sets the property called "status" |
| **Date** | `D` | Sets the date called "due", or else the first date. Type it as you say it: "fri", "in 3 weeks" |
| **Tag** | `T` | Adds a tag, or takes one off |
| **Move** | `M` | Moves the pages into a page or a project, or to the top of Pages |
| **Set property** | | Sets or clears any other property |
| **Move to Trash** (the bin) | `Del` | Asks first when there are more than five pages, or a project among them |
| **All** | `Ctrl+K` | Everything in one list you can search, also **Add to a whiteboard**, **Duplicate** and **Open in tabs** |

The same bar shows when you pick pages in the sidebar (**Select** in a page's menu) or in **All
notes**. One notice has one **Undo** for all the pages. When a page was changed since, Undo names
it, leaves it as it is and takes back the rest.

## Put rows in your own order

When a table has no sort, no grouping and no sub-items, each title cell has a grip. Drag a row by
it, or press **Alt+↑** or **Alt+↓**. Pick several rows and they move together. The order is saved with the view. Add a sort and your order is
set aside; it comes back when you remove the sort.

## Add pages with a form

For a reading log, expenses or contacts: a form asks for the properties you choose, in your order,
and makes one page of each answer.

- **Make one:** the arrow beside **New** has **New with a form…**. The first time, a page with the form
  opens with its settings: the tag, the properties, which are **Required**, a line of help, and
  whether to ask for the page's text. Drag a property to move it.
- **Fill it in** with the keys: **Tab** goes to the next field, **Enter** adds the page and the first
  field is ready for the next one. In the text, **Ctrl+Enter** adds.
- What does not fit is said at its field. What you typed stays, also when the window is closed or
  the page could not be saved.
- The form is a page: pin it, choose it as the place of a quick note, or show it in another page with
  `![[Reading log form]]`. **More** → **Forms…** and `Ctrl+K` list them all. Type `/form` to put one
  in a page.
- When a property it asks for is renamed or deleted, the form says which one is gone and offers
  another.

## Sub-items

Rows can have rows inside them. A sub-item is a page inside another page, so it stands there in
the sidebar too.

- **Turn it on** with **More** → **Sub-items** → **Show sub-items**. A row with sub-items gets a
  **▸** that opens them. **Expand all** and **Collapse all** are in the same menu.
- **Make one:** choose **Add sub-item** in a row's menu, or press `Ctrl+Shift+Enter` on the row.
- **Put a row inside another:** drag it onto the middle of that row, or press **Tab** on its title
  cell to put it under the row above. **Shift+Tab** takes it out.
- With a filter on, a row that matches still shows when its parent does not. The parent is then
  greyed out.
- In a board, list, gallery or timeline, a sub-item shows a small "↳ Parent" chip. **More** has
  **Hide sub-items** there.

## The calendar and the timeline

A calendar opens on the month nearest to today that has a page in it. Pages without a date are
counted beside it. **More** → **Dates from** chooses which date counts.

A timeline draws pages as bars from a start date to an end date. A page with only a start date is
a marker. A name too long for its bar stands beside it.

- **Move through time** with the scroll bar at the bottom, which is always in sight, with **‹** and
  **›**, or by dragging the empty ground. **Today** goes to now, and **Week**, **Month** and
  **Quarter** set the scale.
- **Double-click the empty ground** to make a page on that day, in that lane.
- **More** has **Starts at**, **Ends at**, **Lanes by** and **Rows shown**.
- **Drag a bar** to shift both dates, or an edge to change one. With the keyboard, **Alt+←/→**
  shifts a bar by a day and **Alt+Shift+←/→** moves only its end.
- **Open a page beside:** rest the mouse on its bar, and its icon becomes the button for it.
- Pages without dates are behind a button such as **3 without a date**, where you give them some.
- When the tag has no date, **Add Start and Due** makes the two.

## Charts

A chart draws the pages of a view as columns, bars, a line, an area, a pie, a ring or one large
number. The line over it says what it draws, and each part of that line is a menu:

- **What is measured:** the number of pages, or the sum, average, smallest or largest of a number
  property.
- **By** any property, or by when a page was made or changed. Dates are gathered by day, week,
  month, quarter or year. A page with several choices counts in each of them.
- **Colour** by a second property.

The view's filters and its search count here too. Press a mark to list its pages. **More** has
**Show the numbers**, a table under the chart, and also **Largest first** and **Hide empty
groups**. A pie shows at most six parts and other charts thirty groups; the rest is one part,
"Other".

The arrow at the end of the line takes the chart elsewhere:

- **Put on a slide** makes a slide with a real chart, in a new presentation or at the end of one you
  have. When its numbers have changed since, the presentation says so, and **Review** shows the old
  numbers beside the new ones before anything changes. One large number has no slide.
- **Copy the numbers** for a spreadsheet, or save a picture (PNG) or a drawing (SVG).

A published page shows the chart as a picture with its numbers. On paper the numbers go with it.

KastenFlow 1.2.5 does not know charts. It leaves them out of the tabs, shows the other views as
before, and keeps the chart in the file.

## Show a database in a page

Type `/` in a page and choose **Table view**, **Board view** or another view, then pick the tag.
The database stands in the page and is live: what you change there is changed everywhere. A press on
its name opens it in full, and the path at the top leads back to the page.

## Several pages as a view

Pages that have no tag in common can stand together in a page as a list, a table, a gallery or a
board. The view is a list of links you chose, and the pages themselves are not changed.

- **From pages you picked:** choose **Put in a view** in the bar, then **List**, **Table**,
  **Gallery** or **Board**. It goes to the end of the page that is open, or asks **Which page?**.
- **From links in a page:** select the lines they stand on, or choose **Select** in the menu of a link that
  stands alone on its line and click the others. The same bar shows, and the view takes the place of
  the links.
- **From nothing:** type `/` and choose **List of pages**, then pick the pages.
- **Add pages** by dragging them to their place in the view, or with **New**, which makes a sub-page
  of the page you are on.
- **Take out of this view**, in a page's menu, removes only the link. The page stays where it is.
- **Change the kind or the name** with the control at the left of the bar.

Sorting, filters and properties work as in a database. A formula belongs to a tag: its result shows
here, and you change it in the tag's database. A board needs a choice to make its columns from; **Add a Status to these pages** writes one
into each page that has none. A page in the trash is left out until it is restored. **Turn into a
list of links**, in the block's menu, makes the view an ordinary list again.

## A project's views in a page

On a page of a project, type `/` and choose **Project tasks**, **Project board**, **Project
timeline**, **Project pages** or one of the project's own views. What you change in it is changed
in the project. A press on its name opens it there. In the text it is one line,
`![[Trip#view:Board]]`, which you can also write in a page of another project. When a view is renamed
in its project, these lines are changed with it. **Project pages** has its filter and sort above it;
they are kept for the project, so every page that shows it shows the same.

**Change project layout** in the command palette arranges a project's page: **Board + notes**,
**Timeline + tasks** or **Sub-pages in two columns**. Your text is kept, and one **Undo** takes the
layout back.

## Turn a table in a page into a database

1. Put the cursor in the table and press **Ctrl+/**.
2. Choose **Turn into database** and give it a name.
3. Press Enter.

The first column becomes the titles of the pages, and each other column a property. Numbers, dates
(`YYYY-MM-DD`), checkboxes and web addresses are recognised; the rest is text. The database takes
the table's place in the page, and **Undo** puts the table back. A table can have up to 98 rows for this.

## Paste from a spreadsheet

Copy cells in Excel, Google Sheets or Numbers, click a cell in the table and press **Ctrl+V**. The
cells land from there on.

- Each value is read by its column's type: `1,250.75` as a number, `October 2, 2026` as a date,
  *yes* as a tick. An empty cell clears the value.
- Rows past the end of the table become new pages. The first column is the title.
- A value that does not fit is left out and named in the notice, and the cell keeps what it had. The
  same goes for a date that could mean two days, such as `10/2/2026`.
- A paste holds up to 1,000 rows and is one change with **Undo**. When it is too large for one
  change, the notice offers to paste the first part.

## Rename, retype and undo

- **Rename a property** in **Properties**, or an option in its column's menu → **Options**. The new
  name goes into every page, view, filter and formula that uses it.
- **Change a property's type** and the values are written the way the new type holds them. When
  some cannot be, the window says which before anything is changed.
- **Remove** a property, an option or a view, and the notice has **Undo**. Pages keep the values of
  a property or an option that was removed.
- **Ctrl+Z** on the table takes back the last change: a cell, a filter, a sort, a view.
- **Rename or merge a tag** with **More** → **Rename or merge this tag…**. The window lists what
  follows the new name. Give it the name of another tag and the two become one. One **Undo** takes
  it all back. `#task`, `#skill` and `#capture` belong to the app and keep their names.

## Formula properties

A formula property is a column worked out from the others. It is read-only, shown with
a small sigma, and never stored in the page: change what it reads and the value
follows.

1. Open the tag's **Properties**, add a property and choose the type **Formula**.
2. Type the formula, or press **Functions** and pick one. A line under the field says
   what is wrong, and where, as you type.
3. Save.

The functions:

| Function | Gives | Example |
| --- | --- | --- |
| `days_until(date)` | Days from today to a date; negative once it has passed | `days_until(deadline)` |
| `days_since(date)` | Days since a date; negative while it is still ahead | `days_since(created)` |
| `count(list)` | How many items a list property holds | `count(blocks)` |
| `count_backlinks()` | How many notes link to this one | `count_backlinks()` |
| `sum(relation.number)` | The total of a number on each related note | `sum(tasks.points)` |
| `min(relation.number)` | The smallest | `min(tasks.points)` |
| `max(relation.number)` | The largest | `max(tasks.points)` |
| `if_empty(a, b)` | `a`, or `b` when `a` is empty | `if_empty(venue, "TBD")` |

A formula is at most 400 characters. It can use other properties by name (and the
built-in `title`, `created`, `updated` and `modified`), but not another formula. A
cell that cannot be worked out is left empty with a warning chip that says why (for
example, a date that is not a date), and the row stays. You can sort and filter by a
formula and calculate a total of one, but not group by one.
