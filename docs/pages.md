# Pages: columns, width, folded properties and order

A few ways to shape a page and its place in the sidebar. The basics of writing are in
[A tour of the app](guide.md#a-tour-of-the-app), and what each key does in
[Keys while you write](writing-keys.md).

- [Columns](#columns)
- [Widgets](#widgets)
- [Page width](#page-width)
- [Fold a page's properties](#fold-a-pages-properties)
- [Order of sub-pages](#order-of-sub-pages)
- [The page menu](#the-page-menu)

## Columns

Put blocks side by side.

1. On an empty line type `/columns` and press Enter, or `/columns 2` or `/columns 3`
   to choose the number. You get that many columns with the cursor in the first.
2. Write in each column as usual. Lists, tables, toggles, callouts, code, maths and
   embedded pages all work inside a column.

You can also make columns from blocks you already have:

- **Drag** a block by its handle to the right edge of another block, or well past
  its left edge. An upright line shows where it will go. Let go and the two stand
  side by side. The same at the edge of a column adds a column there.
- **From the block menu**, choose **Turn into columns**. One block gets an empty
  column beside it. Up to four selected blocks get a column each, and more are
  split into two halves.
- **From the keyboard**, press **Alt+Shift+Right** to put a block beside the one
  above it (on a Mac press Escape first, then Option+Shift with the arrow).

There can be up to five columns.

To move things around:

- **Move a block to another column:** drag its block handle into the other column,
  or put the cursor in it and press **Alt+Shift+Left** or **Alt+Shift+Right**.
  Past the last or the first column, the block gets a new column of its own.
- **Change the widths:** drag the thin divider between two columns. It takes one
  undo step, and Escape cancels the drag. From the keyboard, Tab to a divider and
  press Left or Right (5 % each), or Home for equal widths.
- **Add or take away a column:** open the block menu of a block in the column and
  choose **Columns**. There you can add a column, remove this one (its blocks move
  into the column beside it), make the widths equal, or turn everything back into
  plain blocks.
- Drag the last block out of a column and the column goes. When only one column is
  left, its blocks become plain blocks again.
- In a narrow pane the columns stack, one under the other, and the dividers hide:
  two columns below about 460 pixels, three below 560, four or more below 640.

The first time you make columns on a page of normal width, a notice offers the wide
page. It comes once; the page menu has the width at any time.

Limits: columns do not nest (you cannot put columns inside a column), and **Present
this page** treats a set of columns as one block.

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

## Widgets

A widget is a small live block in a page: a counter, a clock, a list of the to-dos that are due, a calculator. Type `/widget` to see them all, or the name of one, such as `/counter`, and press Enter. No plugin and no AI is needed.

- **Change it.** Click beside its controls, or pick the block and press Enter: its settings open, and every change shows at once. Its values are changed right in the page: plus and minus, a slider, a tick.
- **Undo.** Ctrl+Z takes a change back. Quick changes one after the other, such as ten clicks on a counter, are one step.
- **Move it** by its handle, as any block, also into columns.
- **Edit as text.** A widget is a few lines of text in the page's file ([what they mean](widgets.md)). At the foot of its settings you can change the lines themselves.
- **Buttons** do one thing when you press them: add a to-do, make a page from a template, write a journal line, or tick or untick a whole list. They never press themselves, and the notice has Undo.

**Ask for a block.** Type `/ask for a block` and say what you need: “a calculator for my loan”, “a chart of my tasks this month”. The block shows as it is made. **Add to page** keeps it; from then on it works without AI and without the internet. The sparkle on a widget changes it the same way (“make it monthly”).

In the chat, an answer can hold a live block too, with **Add to page** under it. Settings → AI → Chat has the choice: Automatic, Fewer or Off.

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

Folding only changes how the page looks. The file is not touched, so nothing is
written and Undo has nothing to take back.

## Sub-pages

At the foot of a page, below the sub-pages its text does not link to, stands **New
sub-page**. Click it (or press Enter on it), type the title and press **Enter**: the page
is made under this one and opens with the cursor in its text. **Escape** makes nothing.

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

The ••• menu groups the actions. First **Copy link** and **Open in** (a new tab, a split
view, the side peek, and where the page's own links open), then the style (font, size and
width), then what you do with the page (duplicate, move, save as a template, lock for
agents), then submenus: **View** (fold sections, the sections layout, folding properties,
turning a page into a smart page) and **Present & export** (present, turn sections into a
deck, Send to LaTeX, export a smart page as HTML, and so on), and **Ask AI about this
page**. **Export…** makes a PDF, a Word file, a web page or a Markdown file of the page and
prints it ([What each export keeps](exports.md)). **Move to Trash** stays in view at the foot of the menu while the rest scrolls.
Every action is also in the command palette.
