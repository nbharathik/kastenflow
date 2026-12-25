# Pages: how they open, columns, width, folded properties, dates and order

A few ways to shape a page and its place in the sidebar. The basics of writing are in
[A tour of the app](guide.md#a-tour-of-the-app), and what each key does in
[Keys while you write](writing-keys.md).

- [How pages open](#how-pages-open)
- [Columns](#columns)
- [Widgets](#widgets)
- [Page width](#page-width)
- [Fold a page's properties](#fold-a-pages-properties)
- [Dates in the text](#dates-in-the-text)
- [Order of sub-pages](#order-of-sub-pages)
- [Pictures from the web](#pictures-from-the-web)
- [Move blocks to another page](#move-blocks-to-another-page)
- [Merge pages](#merge-pages)
- [Read aloud](#read-aloud)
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
| Project overview | **Project overview** in a project's menu and in the palette | The page's panel |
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
- **Customize layout**, among the words that show above the title when you point there, has the
  page's font, text size and width, and whether its properties are shown or folded.

Folding only changes how the page looks. The file is not touched, so nothing is
written and Undo has nothing to take back.

## Dates in the text

A link to a day, such as `[[2027-01-01]]`, reads as a date: **Today**, **Tomorrow** or
**Yesterday**, else the weekday and the day, with the year when it is another one. The day needs
no page of its own. Point at it for the full date. A link with its own words
(`[[2027-01-01|the launch]]`) keeps them.

- **Write one:** type `@` and a day (`@tomorrow`, `@next fri 3pm`), or `@2027-01-01` and a space.
- **Change it:** click it, or pick it with the arrow keys and press **Enter**. A small calendar
  opens on it. Click a day, move with the arrow keys and **Page Up** or **Page Down** and press
  **Enter**, or type a day in words ("in 3 weeks"). **Escape** leaves it as it was. One Undo
  takes the change back.
- **Open the day:** choose *Open the day* in the calendar, or **Ctrl+click** the date for a new
  tab. A journal page is made when you write in it, not when you look.

The file keeps the plain date, so it means the same in every app and on every day. `@2027-01-01`
in a file from elsewhere is shown the same way and stays as it is written; put the cursor beside
it to edit it by hand.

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

## Links to one block

A link can go to one paragraph, list item, table or quote of a page, not only to the page
or one of its headings.

- **Copy a link:** *Copy link to this block* in the block's menu, or **Ctrl+Alt+K** with
  the cursor in the block. Paste it anywhere as text.
- **Write one:** type `[[`, the page's title and `#^`. The page's blocks are listed by
  their words; keep typing to find one. `[[#^` lists the blocks of the page you are on.
- **Show the block itself:** paste a copied link on an empty line and pick *Show the block
  here*, or write `![[Page#^name]]` on a line of its own. A list item comes with the items
  in it. It changes when its page does, and the arrow beside it opens that page.

The link goes to a short name that is written after the block in the file, `^k3x9ab`, as
Obsidian does it. You do not see it on the page, only a small mark beside the block while
you point at it. The name stays with the block as you edit, split or move it, and a copy of
the block does not take it along. When a block is gone, its links still open the page and
say so.

## Move blocks to another page

When part of a page has grown into something of its own, pick its blocks (one, or several
with Shift) and open their menu from the handle or with **Ctrl+/**:

- **Turn into → Page** makes a sub-page of them, named after their first heading or
  their first words. From a journal day or a card it is a page of its own.
- **Move to page…** puts them at the end of a page you choose. Type to find it; the pages
  you opened last come first, and the last row makes a new page of the words you typed.

A link to that page stands where the blocks were, and links to a heading that moved follow
it. The text is moved exactly as it is written in the file. **Undo** in the notice, or
**Ctrl+Z** outside the text, puts everything back in one step.

This works for blocks on the page, in a toggle and in a column, and for items of a list.
Blocks inside a callout or a quote have no such entries: move the whole box, or take the
blocks out first. A footnote or a reference link the text uses goes along, and stays on the
page too if it is still needed there.

## Merge pages

**Merge into…** in a page's ••• menu puts its text at the end of another page, under a
heading with its title. Links to the page follow, the page itself goes to the trash, and the
other page opens. **Undo** takes it all back.

To merge several pages at once, pick them in the sidebar and press *Merge into a page* in
the bar. Journal days, projects and smart pages cannot be merged, nor can a page that has
sub-pages: move those first.

## Pictures from the web

A page never loads a picture from the web by itself, because that would tell the site
that you are reading it, and when. In its place is a quiet box with the picture's
description, its site, and what you can do:

- **Show once** fetches the picture and shows it until you close the page. Nothing is saved.
- **Keep in my notes** saves it in the vault's `assets/` folder and changes the link in the
  page to that file. The description, the caption and the size stay as they are, and one
  Ctrl+Z takes the change back.
- **Keep all** (on a page with several) does that for each of them. Those that cannot be
  loaded stay as they are.
- **Open** opens the picture's address in the browser.

A picture inside a line of text is a small chip with the same choices in a menu. With the
keyboard, pick the picture with the arrow keys and press Enter or Tab. In a page shown inside
another there are only **Show once** and **Open**: open that page to keep its pictures.

When you paste an article that has pictures from the web, one line offers to keep them. Go
on typing to leave them on the web. An address you type or paste into an empty picture is
kept at once.

The desktop app fetches the picture directly, without cookies and without saying which page
it is for. The site still sees your internet address, as with any visit. Pictures up to 20 MB
are fetched (PNG, JPEG, GIF, WebP, AVIF and SVG, whose scripts and outside links are taken
out), and never from this computer or the local network.

## Read aloud

A voice of your computer reads a page to you while you follow, or while you do something else.

- **The whole page:** **Read this page aloud** in the ••• menu.
- **From where you are:** put the cursor in a sentence and choose **Read aloud from here** in
  the command palette.
- **Some words:** select them and press the speaker in the bar over them.

A small bar at the foot of the window has a sentence back (**Shift+F7**), pause (**F9**), a
sentence on (**F7**), the speed, and stop (**Esc**). The sentence being read is marked in the page and
stays in view. Scroll away and the page stays where you put it; it follows again once you are
back at the sentence, or when you step a sentence. Your cursor does not move, so you can go on writing.

To-dos are read with "To do" or "Done", and tables row by row, each cell after the heading of its
column. A formula is read as "formula", code is skipped with a word, and a picture is read by its
description.

Only voices that work on this computer are used, so nothing you write is sent anywhere. Where
there is none, Read aloud does not show: add a voice in your computer's own settings for speech
or accessibility. The voice follows the language of the page when there is one for it.
**Settings → Pages → Reading aloud, speed** has the usual speed. Closing the page stops the
reading.

## The page menu

The ••• menu groups the actions. First **Copy link**, **Open in** (a new tab, a split
view, the side peek) for this once and [**Opens in**](#opens-in-for-one-page-or-project) for
every time, then the style (font, size and
width), then what you do with the page (duplicate, move, merge, save as a template, lock
for agents), then submenus: **View** (fold sections, the sections layout, folding properties,
turning a page into a smart page) and **Present & export** (present, turn sections into a
deck, Send to LaTeX, export a smart page as HTML, and so on), and **Ask AI about this
page**. **Move to Trash** stays in view at the foot of the menu while the rest scrolls.
Every action is also in the command palette.
