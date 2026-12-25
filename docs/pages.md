# Pages: how they open, columns, width, folded properties and order

A few ways to shape a page and its place in the sidebar. The basics of writing are in
[A tour of the app](guide.md#a-tour-of-the-app), and what each key does in
[Keys while you write](writing-keys.md).

- [How pages open](#how-pages-open)
- [Columns](#columns)
- [Page width](#page-width)
- [Fold a page's properties](#fold-a-pages-properties)
- [Order of sub-pages](#order-of-sub-pages)
- [The page menu](#the-page-menu)

## How pages open

A click opens a page as the full page, in the tab you are in: from a link, a sub-page, the
sidebar, a table, a board or the calendar. **Back** brings you to where you were.

A click with a key opens it elsewhere this once: **Ctrl** in a new tab, **Ctrl+Alt** to the
right, **Shift** in the side stack and **Alt** in a split. A right-click has the same ways
by name, with the side peek and the center peek.

### Beside a list

A **side peek** shows a page beside the list you picked it in. The list makes room for it
and goes on working, so you can read through many pages without leaving it.

- **Open one:** move to a row with the arrow keys and press **Space** (in a list of to-dos,
  where Space ticks, press **→**), or choose **Open in side peek** in the row's menu.
- **Go on to another:** press another row, or go through the list with **↑** and **↓**; the
  peek follows. While you are in the page itself, **Ctrl+Shift+J** is the next page of the
  list and **Ctrl+Shift+K** the one before.
- **Follow a link** in it, and that page shows in the peek too. **Back** goes through the
  pages you saw in it, then closes it.
- **Make it wider or narrower:** drag its edge.
- **Open it as the full page:** the second button in its bar, or **Ctrl+Enter** while you are
  in the bar.
- **Close it:** **Esc**, or a press on empty space beside it.

A **center peek** shows the page over the middle of the window instead. Decks and diagrams
have no peek: they open in full.

### The open button

Point at a page in a list, or at a link to one, and a small button shows that opens it
beside. It is there for the keyboard too, and Settings can turn it off.

### Opens in: for one page or project

**Opens in**, in the ••• menu of a page or a project, says how it opens: **Full page**,
**Side peek**, **Center peek**, **To the right** or **New tab**.

- On a page it counts for that page and every page inside it, at any depth.
- On a project it counts for all of the project's pages. The project's own page always
  opens in full.
- The nearest choice wins: the page's own, then that of the page it is in, then the
  project's. **Same as above** takes a page's own choice away.

It is kept in the page's header as `opens`, so it goes with the page. A click with a key
and the ways in the Open menu still do what they say, and in an open peek a link stays in
the peek.

### For everything else

**Settings → Pages → How pages open** has the ways for all other pages:

| Setting | What it is for | To begin with |
|---|---|---|
| Links and sub-pages | A click on a link or a sub-page | Full page |
| Pages in views | A page picked in the calendar, a table, a board of cards or Tasks | Full page |
| Pages in the sidebar | A click on a page in the sidebar | As links do |
| Project overview | A click on a project's overview | Full page |
| Open button on pages | The small button under the pointer | On |
| Open to the right | Whether that adds a tab to the pane there or replaces the one shown | Adds a tab |
| Pages open in new tabs | What you click gets a tab of its own | Off |

**Reset**, beside the group's title, shows when something in it differs and puts all of it
back at once, with **Undo** in the notice.

## Columns

Put blocks side by side.

1. On an empty line type `/columns` and press Enter, or `/columns 2` or `/columns 3`
   to choose the number. You get that many columns with the cursor in the first.
2. Write in each column as usual. Lists, tables, toggles, callouts, code, maths and
   embedded pages all work inside a column.

To move things around:

- **Move a block to another column:** drag its block handle into the other column,
  or put the cursor in it and press **Alt+Shift+Left** or **Alt+Shift+Right**
  (on a Mac press Escape first, then Option+Shift with the arrow).
- **Change the widths:** drag the thin divider between two columns. It takes one
  undo step, and Escape cancels the drag. From the keyboard, Tab to a divider and
  press Left or Right (5 % each), or Home for equal widths.
- Below about 640 pixels of width (a narrow pane) the columns stack, one under the
  other, and the dividers hide.

Limits: columns do not nest (you cannot put columns inside a column), the number of
columns is chosen when you make them (to change it, edit the block's text, below),
and **Present this page** treats a set of columns as one block.

In the file, the columns are plain comments, so any other editor shows your text in
order and the page stays readable without KastenFlow:

```markdown
<!-- columns 30/70 -->

Left column.

<!-- column -->

Right column.

<!-- /columns -->
```

KastenFlow never changes a byte of a page that has no columns, and when you edit one
column only that column is rewritten. [The vault format](vault-format.md#columns)
has the details.

## Page width

A page can be **Normal**, **Wide** or **Full** width.

- **For one page:** open its ••• menu and choose Normal, Wide or Full in the Style
  group (two clicks). The group works with the arrow keys.
- **For every page:** Settings → Pages → *Page width*. A page's own choice wins; **Use
  the default style** in its menu clears it.
- **From the palette:** *Wide pages* and *Full width pages* switch between that width
  and normal.

Wide suits tables and code while keeping paragraphs readable; Full uses the whole
pane. A blank journal day follows the same setting. The choice is kept in the page's
header as `width: wide` (or `full` or `normal`).

## Fold a page's properties

A page with a lot of tags and properties can fold them into one line.

- Click the line above the properties (open it reads "Properties"; folded it is one
  quiet line with the first values and how many more there are, then the tags), or press
  **Ctrl+Alt+P**, to fold or unfold.
- In a new installation every page starts folded. Your choice for a page is remembered for
  that page on this computer. A project page whose home you folded away has **Project
  home** in the same line.
- Settings → Pages → *Properties on pages* sets the default for every page: **Shown**,
  **Folded** or **Folded when more than 3**.
- In the palette: *Fold properties*, *Unfold properties*, and *Fold properties on
  every page* (which clears every page's own choice). The page's ••• menu has the same
  under View.
- **Add property** unfolds the line so you see what you are adding.
- **Customize layout**, among the words that show above the title when you point there, has the
  page's font, text size and width, and whether its properties are shown or folded.

Folding only changes how the page looks. The file is not touched, so nothing is
written and Undo has nothing to take back.

## Order of sub-pages

A page's sub-pages are listed alphabetically until you put them in your own order.
This applies to pages inside another page.

- **Drag** a sub-page to the top or bottom edge of a sibling in the sidebar. A line
  shows where it will land. Dropping on the middle of a row puts it inside that
  page instead; dropping on the edge of a top-level row takes it out to a page of its
  own.
- **Keyboard:** focus a row and press **Alt+Up** or **Alt+Down**.
- **Menu:** the row's menu has *Move up* and *Move down*, and the palette has *Move
  this page up* and *Move this page down*.

Each move says what it did, with **Undo** in the notice. At the top or bottom, or for
a page that is not inside another page, you get one sentence saying why nothing
moved. The order is stored in the parent page's header, and the page footer's
sub-page list follows it.

## The page menu

The ••• menu groups the actions. First **Copy link**, **Open in** (a new tab, a split
view, the side peek) for this once and [**Opens in**](#opens-in-for-one-page-or-project) for
every time, then the style (font, size and
width), then what you do with the page (duplicate, move, save as a template, lock for
agents), then submenus: **View** (fold sections, the sections layout, folding properties,
turning a page into a smart page) and **Present & export** (present, turn sections into a
deck, Send to LaTeX, export a smart page as HTML, and so on), and **Ask AI about this
page**. **Move to Trash** stays in view at the foot of the menu while the rest scrolls.
Every action is also in the command palette.
