# Tables and databases

A tag can carry typed properties and saved views: that is a database. Pages with the
tag are its rows. This page is about working with them in bulk. The basics (what a
tag database is, the table, board, list, gallery and calendar views) are in [A tour of
the app](guide.md#a-tour-of-the-app).

- [The bar over a view](#the-bar-over-a-view)
- [Lists, galleries and boards](#lists-galleries-and-boards)
- [Sub-items](#sub-items)
- [Group rows and calculate](#group-rows-and-calculate)
- [Sort, filter and display](#sort-filter-and-display)
- [Select rows and change many at once](#select-rows-and-change-many-at-once)
- [Put rows in your own order](#put-rows-in-your-own-order)
- [Paste from a spreadsheet](#paste-from-a-spreadsheet)
- [Turn a table in a page into a database](#turn-a-table-in-a-page-into-a-database)
- [Several pages as a view](#several-pages-as-a-view)
- [The calendar and the timeline](#the-calendar-and-the-timeline)
- [Charts](#charts)
- [Rename, retype and undo](#rename-retype-and-undo)
- [A project's views in a page](#a-projects-views-in-a-page)
- [Formula properties](#formula-properties)

## The bar over a view

One bar holds the views as tabs and, at its right, **Filter**, **Search in this view**
(`/`), **Properties**, **More** and **New**.

- **Tabs:** a tab's menu has *Rename* (`F2`), *Duplicate*, *Show as* (table, board, list,
  gallery, calendar, timeline) and *Delete view*, which has **Undo**. **+** adds a view.
  Drag a tab, or press **Alt+arrow** on it, to change the order.
- **Properties** says what this view shows and in which order, makes a new property and
  opens the full editor (*Edit properties…*). Each view keeps its own choice.
- **More** has the settings that fit the kind of view: sorting, grouping, the look of the
  cards, the layout of the table, the dates of a calendar or a timeline.
- **Chips** under the bar show the filters, sorts and grouping that are on. Click one to
  change it; **Clear** takes them all off and has **Undo**.
- **New** makes a page with the tag and the values the filters ask for, and opens it
  beside the view with its title ready to type.

## Lists, galleries and boards

- **Open beside:** press `Space` on a row or card, or its button when you point at it. The
  page opens next to the view and follows as you move. The other keys are in [Keys in
  lists](guide.md#keys-in-lists).
- **Several new pages in a row:** in a list or a gallery, press `C` or use **New** at the
  end. Enter makes the page and the field stays for the next one. Several pasted lines make
  one page each.
- **Groups:** a list and a gallery can be grouped like a table. Drag a page into another
  group to give it that group's value.
- **Gallery:** *Card preview* is the cover, the first lines or nothing, and *Card size* is
  small, medium or large.
- **Board:** drag a card to another column, or press **Alt+←/→**; **Alt+↑/↓** moves it
  within the column when the view has no sort. Picked cards move together, and Escape
  while you drag puts them back. A column's menu has *Hide empty columns*, *Group by* and
  *Colour by*. When the tag has nothing to make columns from, **Add a Status** makes a
  property with Todo, Doing and Done.

## Sub-items

Rows can have rows inside them. A sub-item is a page inside another page (a
sub-page), so the structure shows in the sidebar too.

- Turn it on with **More** in the view bar → **Show sub-items**.
  Rows with sub-items get a **▸** that opens them, to any depth. **Expand all** and
  **Collapse all** are in the same menu. Which rows are open is remembered for the
  view on this computer.
- **Make a sub-item:** point at a row and press the **+** in its title, or
  Ctrl+Shift+Enter, or right-click → *Add sub-item*. Type a title and press Enter; the
  field stays for the next one and Escape ends it.
- **Nest and un-nest:** drag a row onto the middle of another to put it inside;
  drop it on the gap between rows to move it to that row's level. Or press **Tab**
  (put it under the row above) and **Shift+Tab** (take it out) on the title cell. Each
  is one change with **Undo** in the notice.
- **Keys:** → opens a closed row and ← closes an open one.
- With a filter on, a row that matches but sits under one that does not still shows,
  with its parents greyed out.
- In the board, list, gallery and timeline views, a sub-item shows a small "↳ Parent"
  chip. **More** has *Hide sub-items* there if you would rather see only
  top-level rows.

## Group rows and calculate

- **Group by:** **More** → *Group by* in the view bar (choose *No grouping* to undo
  it), or a column's menu → *Group by this column*. A table can be grouped by a select,
  multi-select, checkbox, date or relation property. Rows without a value go in "No
  value" at the end. A row with several values is grouped under its first.
- **Fold a group:** click its header, or Ctrl+Shift+Up for the group of the active row
  and Ctrl+Shift+Down to open all. Right-click a header for *Collapse all groups*.
  Sub-items stay in their parent's group.
- **Calculations:** a column's menu → *Calculate*, or **More → Show
  calculations**.
  A row at the foot of the table (and in each group header) shows one value per
  column; click it to choose. A text column offers *Count all*, *Count empty*, *Count
  not empty* and *Count unique values*; a checkbox column adds *Percent checked*; a
  number or formula column adds *Sum*, *Average*, *Median*, *Minimum*, *Maximum* and
  *Range*; a date column adds *Earliest date*, *Latest date* and *Range*. The values
  cover the rows the filters show.

## Sort, filter and display

- **Sort by several things:** each sort is a chip. Once there are two they are
  numbered; drag a chip, or press **Alt+arrow** on it, to change which comes first.
- **Match all or match any:** with two or more filters, the **Match all** button
  switches to **Match any**. (One switch for the whole list, not nested groups.)
- **Conditions that fit:** a filter offers what makes sense for the property. A number
  has *is more than*, *is at least*, *is less than* and *is at most*, a select its
  options, a relation a page to pick, a day *is before* and *is after*.
- **Change a filter:** click its chip. The **×** takes it off.
- **A filter that finds nothing** says why when it never can: its option is gone, the
  property was removed, or two filters rule each other out. Its chip is marked too.
- **New rows show up:** a page made in a view takes the values its filters ask for. When
  it still does not match, it stays in sight until you leave the view, with a line that
  says what the view asks for.
- **Order:** "Item 2" comes before "Item 10", a value that does not fit its property (a
  word in a number property) comes after those that do, and empty ones come last. Agents
  read the rows in the same order.
- **Filters by day:** type a day ("2 oct", "next friday") or take a word that moves with
  today, such as *Today*, *This week*, *Next 7 days* or *Overdue* (what is done is never
  overdue).
- **Layout** (**More** in the view bar): *Wrap cells* (up to two lines), *Freeze the title
  column* (it stays in place when you scroll sideways; on by default), *Show
  calculations*, and the row height, *Comfortable* or *Compact*.

## Select rows and change many at once

- **Pick rows:** the checkbox in the title cell (it shows when you point at a row),
  **Space** on the title cell, **Shift+click** for a run, **Shift+↑/↓** to extend with the
  keyboard, a group's checkbox for a whole group, **Pick all** on the bar, Escape to
  clear. With a filter on, a row the filter hides, or a greyed parent, is not picked
  by "Pick all".
- **The bar** that appears under the table:

  | Button | Key | What it does |
  | --- | --- | --- |
  | **Status** | `S` | Sets the select property called "status", when the database has one. |
  | **Date** | `D` | Sets the date called "due", or else the first date property. Type it as you say it: "fri", "2 oct", "in 3 weeks". |
  | **Tag** | `T` | Adds a tag, or takes off one they have (**Take off #…**). |
  | **Move** | `M` | Moves the pages to a project, or to Pages. |
  | **Set property** | | Pick a property, then a value (a list for select and checkbox, typed text for the rest), or **Clear**. |
  | **Move to trash** (the bin) | `Del` | Moves them to the trash. Over five pages, or with a project among them, it asks first. |
  | **All** | `Ctrl+K` | Everything in one list you can search, also **Put inside a page**, **Add to a whiteboard**, **Duplicate**, **Open side by side** and **Open in tabs**. |

- Setting, tagging, moving and adding to a whiteboard have one notice with one **Undo**
  for all the pages. Rows that already had the value are skipped and counted ("2 already
  were"). Duplicate and the trash go page by page, with one notice and one Undo for the lot.
- You can change **any number of rows**. Each hundred is one entry in the history, and the
  bar shows how far it is. If one part is refused, what was done before it stays, the notice
  says how many, and its Undo takes those back. When a page was changed since, Undo names it,
  leaves the pages changed together with it as they are, and takes back the rest.
- **Open in tabs** opens the first 20 of a long pick; **Open all** in the notice opens the rest.

## Put rows in your own order

When a view has **no sort**, is not grouped, and has no sub-items, each title cell has
a grip. Drag a row by it, or press **Alt+↑ / Alt+↓** to move the active row one place.
The order is saved with the view and shown to everyone who opens it; each move has
**Undo**. Add a sort and the order is set aside (and comes back when you remove the
sort).

## Add pages with a form

For a reading log, expenses, contacts or lab samples: a form asks for the properties you
choose, in your order, and makes one page of each answer. The arrow beside **New** has
**New with a form…**; the tag's **More** menu has **Forms…**, and Ctrl+K has **New with a
form…** for all of them.

- The first time, a page such as "Reading log form" is made and opens with its settings:
  the tag, one line of help, a switch for each property, **Required**, and whether to ask
  for the page's text. Drag a property, or press **Alt** with an arrow key, to move it.
  The sliders button at the form's top right opens them again.
- Fill it in with the keys: **Tab** goes to the next field, **Enter** adds the page and the
  first field is ready for the next one. In the text, Enter is a new line and
  **Ctrl+Enter** adds; Ctrl+Enter adds from anywhere. In a list of choices ↓ and ↑ mark
  one and Enter takes it. A day is typed as you say it ("2 oct", "tomorrow"): Enter takes
  it, Enter again adds.
- Each entry is one new page with the tag, one change with **Undo**. A form in a project
  files its pages there.
- What does not fit is said at its field, and nothing is written until it does. What you
  typed stays: when the tab or the window is closed, and when the page could not be saved.
- The form is a page like any other. Pin it in the sidebar, choose it as the place of a
  quick note, or show it in another page with `![[Reading log form]]`, where it can be
  filled in too. A page can also hold a form among other things: type **/form**.
- When a property a form asks for is renamed or deleted, the form still opens, says which
  one is gone, and offers to use another or take it out.

## Paste from a spreadsheet

Copy cells in Excel, Google Sheets or Numbers (or any tab- or comma-separated text),
click a cell in the table and press **Ctrl+V**. The pasted block lands from that cell.

- Each value is read by its column's type: numbers (even `1,250.75`), dates (`2 Oct
  2026`, `October 2, 2026`, `2026/10/2`), checkboxes (yes, true, x, 1), selects by
  option name, and multi-selects split on commas or semicolons. An empty cell clears the
  value.
- Rows past the end of the table become **new pages** with the tag, the values the
  view's filters imply, and the database's home. The first column is the title.
- A value that does not fit is left empty and named in the notice ("3 values did not
  fit…"). Formula, relation and built-in columns are skipped and named.
- It is **one change** with **Undo**. A paste holds up to 1,000 rows, and at most 100
  changes at a time: if it does not fit, you are asked and **Paste the first 101** (or
  however many fit) does that part.
- Ambiguous dates such as `10/2/2026` are not guessed; they are named instead.

## Turn a table in a page into a database

A plain table in a page can become a real database.

1. Put the cursor in the table and press **Ctrl+/** (or use its block handle).
2. Choose **Turn into database**. A name is asked under the table, filled in from the
   heading above it.
3. Press Enter. The table becomes a tag with one property for each column after the
   first, one page for each row (the first column is the title), and the table in the
   page is replaced by the database view. Numbers, dates (`YYYY-MM-DD`) and
   checkboxes are recognised from the cells; the rest are text.

A table can have up to 98 rows for this. It is one change in the vault, and **Undo** in
the editor puts the table back. The same menu also adds, moves
and removes rows and columns, aligns a column and has **Copy as CSV**. Tab in the last cell adds a row.
Changing a column's alignment rewrites only the line under the header.

## Rename, retype and undo

- **Rename a property** in **Properties**. The new name goes into every page with the
  tag, and into the views, filters, formulas, collections and tables that use it. The
  notice says how many notes it touched.
- **Rename an option** in the column's menu → **Options**, or in **Properties**. The pages
  that have it get the new name.
- **Change a property's type:** values are written the way the new type holds them
  ("12" becomes the number 12). When some cannot be, the window says which before
  anything is changed, and those stay in the pages as they are.
- **Remove** a property or an option, **delete a view** or **clear a cell**: it happens at
  once, and the notice has **Undo**. Pages keep the values of a property or an option
  that was removed.
- **Ctrl+Z** on the table takes back the last change: a cell, a filter, a sort, a view.
- **Rename or merge a tag:** **More** in the bar of its database, or *Rename or merge a tag* in
  **Ctrl+K**. The window lists what follows: the notes, the database with its views,
  collections, databases in pages, projects' tables and smart pages. Give it the name of
  another tag and the two become one. One **Undo** takes all of it back. An agent can
  propose it, and it waits for your review. `#task`, `#skill` and `#capture` belong to
  the app and keep their names.

## Several pages as a view

Pages that have no tag in common can stand together in a page as a list, a table, a gallery or a board. The view is a fixed list of links in that page, and the pages themselves are not changed.

- **From pages you picked:** pick pages in any list, or links in a page, and choose **Put in a view** in the bar, then **List**, **Table**, **Gallery** or **Board**. Links picked in a page are replaced by the view. Words after a link in a list go along with it.
- **Picking links in a page:** a link to a page that stands alone on its line, or begins an item of a list, shows a checkbox in its icon's place when you point at it. Tick one, and from then on a click ticks the others, **Shift+click** ticks a run and Escape lets go (`Ctrl+click` still opens a tab). Selecting several lines that hold only such links picks them too, and on a selected block `X` or `Ctrl+Space` ticks it. The same bar shows at the foot of the page; `Ctrl+K` opens **All** in it. The block's menu (`Ctrl+/`) has **Put in a view** as well.
- **Where it goes:** pages picked anywhere else go to the end of the page that is open in the pane you are in. With no page open it asks **Which page?**, with **New page** first. The notice has **Undo**, and **Open** when the view went to another page. A locked page is left as it is and says why. A page is never put in a view inside itself.
- **Add to a database…**, in the same panel, gives the pages that database's tag instead.
- **From nothing:** type `/` in a page and choose **List of pages**, then pick the pages.
- **Add pages** with **Add pages…** in the menu of the view's kind, by dragging them onto the view, or with **New**, which makes a sub-page of the page the view is in.
- **Take out of this view**, in a page's menu or the bar for picked rows, removes only the link. The page stays where it is.
- The control at the left of the bar changes the kind and gives the view a name, which is only a heading. Sorting, filters and shown properties work as in a database. Without a sort, the pages stand in the order of the links.
- **A board** makes its columns from a choice the pages have. When they have none, **Add a Status to these pages** writes `status: Todo` into each page without a status, with one Undo for all of them. The choices (Todo, Doing, Done) are kept with the view.
- Editing a cell in a table changes that page, as it does anywhere.
- A page in the trash is left out, and the view says how many are not here right now. It is back when the page is restored.
- `Ctrl+Z` in the page takes back a change to the view. **Turn into a list of links**, in the block's menu, makes it an ordinary list again.
- Calculated properties belong to a tag's own database and are not shown.

## The calendar and the timeline

A calendar opens on the month nearest to today that has a page in it. When the month you
look at is empty, a button leads to the next or the last one that is not. Pages without a
date are counted beside it.

A timeline (**+** beside the tabs → *Timeline*) lays notes out in time as bars from a start date
to an end date.

- It starts from the first two date properties the tag has; change them under **More**
  (*Starts at*, *Ends at*) and group rows into lanes with *Lanes by*. Choose a scale
  (week, month or quarter); It opens where its pages are, and **Today** goes
  to now.
- A note with only a start date is a marker. Notes without dates wait in a **No dates**
  list with a **Set dates** button.
- **Drag a bar** to shift both dates, or an edge to change one. From the keyboard,
  focus a bar and press **Alt+←/→** to shift it a day, or **Alt+Shift+←/→** to move only
  the end; the arrow keys move between bars and Enter opens the page. Each gesture is
  one change with **Undo**.
- When the tag has no date property, **Add Start and Due** makes the two, with **Undo**.

## Charts

A chart (**+** beside the tabs → *Chart*) draws the pages of a view as columns, bars, a line, an
area, a pie, a ring or one large number. The line over it says what it draws, and each part of
that line is a menu:

- **What is measured**: the number of pages, or the sum, average, smallest or largest of a
  number property. Pages without a number are left out of an average and of a sum.
- **By** any property, or by when a page was made or changed. A date is gathered by day, week,
  month, quarter or year, with the empty ones between. A page with several choices counts in
  each of them, and the chart says so.
- **Colour** by a second property. Counts and sums then stand on one another; averages stand
  side by side. A choice keeps its colour when filters take others away.

The view's filters and Search count here as everywhere. Press a mark, or go to it with the arrow
keys and press Enter, to list its pages; Esc closes the list. **More** has *Show the numbers* (a
table under the chart), *Largest first* and *Hide empty groups*. A pie shows at most six parts and
other charts thirty groups; what is more is one part, "Other". On paper the numbers go with the
chart.

The arrow at the end of the line takes the chart elsewhere:

- **Put on a slide** makes a slide with a real chart, in a new presentation or at the end of one
  you have. The slide remembers which chart it is of: when its numbers have changed since, the
  presentation says so, and **Review** shows the old numbers beside the new ones before anything
  changes. A chart that is one number has no slide.
- **Copy the numbers** for a spreadsheet, or save the chart as a picture (PNG) or a drawing (SVG).

A page that is published shows the chart as a picture, with its numbers behind a line that opens.

KastenFlow 1.2.5 does not know this kind of view. It leaves the chart out of the tabs, shows the
other views as before (a tag that has only charts shows its pages as a table), and keeps the
chart in the file when you change another view there.

## A project's views in a page

On a page of a project, type `/` and choose **Project tasks**, **Project board**,
**Project timeline**, **Project pages** or one of the project's own views. The view
stands in the page and is live: what you change in it is changed in the project. The
arrow in its corner opens it in the project. In the text it is one line,
`![[Trip#view:Board]]`, which you can also write in a page of another project.

**Change project layout** in the command palette (Ctrl+K) arranges a project's page:

- **Board + notes**: the board, with your text beside it.
- **Timeline + tasks**: the timeline on top, and the tasks beside your text.
- **Sub-pages in two columns**: links to the project's pages that are not on the page yet.

Your text is kept as it is. When it has columns of its own it stays below the views, as
columns do not go inside columns. A layout is one change with **Undo**.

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
