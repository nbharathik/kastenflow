# Pages

A page is where you write. It is made of blocks: text, headings, lists, tables, pictures and
more. This guide is about writing pages, giving them a shape, and having several of them in
front of you. What each key does is in [Keys while you write](writing-keys.md).

- [Write a page](#write-a-page)
- [Link pages and days](#link-pages-and-days)
- [Start from a template](#start-from-a-template)
- [How pages open](#how-pages-open)
- [Arrange tabs, panes and windows](#arrange-tabs-panes-and-windows)
- [Sub-pages](#sub-pages)
- [Columns](#columns)
- [Widgets](#widgets)
- [Page width](#page-width)
- [Fold a page's properties](#fold-a-pages-properties)
- [Split a page into sections](#split-a-page-into-sections)
- [The panel beside a page](#the-panel-beside-a-page)
- [Comment on a page](#comment-on-a-page)
- [Links to one block](#links-to-one-block)
- [Move blocks to another page](#move-blocks-to-another-page)
- [Merge pages](#merge-pages)
- [Read aloud](#read-aloud)
- [Pictures from the web](#pictures-from-the-web)
- [The page menu](#the-page-menu)
- [When something cannot be saved](#when-something-cannot-be-saved)

## Write a page

Press **Ctrl+Shift+N**, type a title, press Enter and write. It is saved as you go. A new page
you leave untouched leaves no file behind.

- **Add a block:** type `/` and a word, such as `/table`, `/callout`, `/image` or `/whiteboard`.
- **Change a block:** press **Ctrl+/**, or click its handle, for **Turn into**, **Colour**,
  **Duplicate** and the rest. Drag the handle to move it. It comes beside the block you click, or
  where the mouse rests in the margin.
- **Write maths** as TeX between dollar signs: `$E = mc^2$` in a line, or `$$` on lines of its
  own. A price such as $5 stays text.
- **Give the page a look:** an empty page offers **Add icon**, **Add cover**, **Add property** and
  **Add tag** above its title. Later they are under **Add** in the page's ••• menu, which has the
  font, the text size and the width too. Click an icon or a cover to change it.
- **Tags and properties** each have a line under the title. A tag can also be a table of all its
  pages: see [Tables and databases](databases.md).
- **Show something else in the page:** `![[Page name]]` on a line of its own shows another page.
  `/whiteboard`, `/deck` and `/database` show those.
- **Find in the page** with **Ctrl+F**, and replace with **Ctrl+Alt+F**. For many pages at once
  see [Find and replace](search.md#find-and-replace).

You can paste a whole article. It goes in while you go on working, and one Ctrl+Z takes it back.
Pasted into the title of a new page, its first line becomes the title.

## Link pages and days

- `[[` links a page. If there is none with that name, the menu offers to make it.
- `@` links a day, a person, a page, a whiteboard, a deck or a tag.
- Paste a web address over selected words to link them.
- **Copy link to this location**, in the menu of a heading, copies a link that still finds the
  heading after the page was renamed or moved.

### Dates in the text

Type `@` and a day as you would say it: `@tomorrow`, `@oct 12`, `@in 3 days`, `@next fri 3pm`.
The link reads as **Today**, **Tomorrow** or **Yesterday**, else as the weekday and the day.
Rest the mouse on it for the full date.

- **Change it:** click it, or pick it with the arrow keys and press **Enter**. Choose a day in the
  small calendar, or type one ("in 3 weeks"). **Escape** leaves it as it was.
- **Open the day:** choose **Open the day** in the calendar, or **Ctrl+click** the date for a new
  tab. A journal page is made when you write in it, not when you look.
- **Date the whole page:** type `@` and a day in its title. The date stands beside the title.

The file keeps the plain date (`[[2027-01-01]]`), so it means the same on every day. A link with
words of its own (`[[2027-01-01|the launch]]`) keeps them.

## Start from a template

Nearly sixty templates come with KastenFlow, among them a daily planner, meeting notes, book notes
and a trip plan. Each fills in the date, the week and the like as it starts.

- **For a new page:** choose **New page from a template…** in **Ctrl+K**, or **From a template** in
  Home's **+ New** menu.
- **For an empty page you are on:** type `/` and choose **Template…**.
- **Make your own:** **Save as template** in the ••• menu of any page. **Edit template** in the
  gallery changes one.
- **For each new journal day:** Settings → Pages → **Journal days start from**.

A **starter kit** sets up a way of working in one step, such as a second brain, a Zettelkasten or
Getting Things Done. It adds a page that explains it, templates, tag databases and whiteboards. It
leaves your own files alone, and one **Undo** takes it all back. The kits are in the gallery's
**Starter kits** tab, and you can pick one when you make a vault.

## How pages open

A click opens a page in the tab you are in. **Back** (**Alt+←**) returns to where you were, with
the page scrolled as you left it.

A click with a key opens it elsewhere this once:

| Click with | Opens it |
| --- | --- |
| **Ctrl** | In a new tab |
| **Ctrl+Alt** | To the right |
| **Shift** | In the side stack |
| **Alt** | In a split |

A right-click on a page in the sidebar or a list has the same ways by name.

### Where you are

The names at the top lead to what is open: the project, each page above this one, and the page
itself. All of them are links.

- **Go back up:** click any name. The last one, the page you are on, takes you to its top.
- **Go to a page beside it:** the arrow before a name lists the pages next to it.
- **From a database, a whiteboard or a diagram** back to the page it stands in: that page is in
  the row too.

### Beside a list

A **side peek** shows a page beside the list you picked it in. The list goes on working, so you
can read through many pages without leaving it.

![A table of papers on the left and, beside it, one of the papers open in the side peek with its title and text](screenshots/side-peek.webp)

- **Open one:** move to a row with the arrow keys and press **Space** (in a list of to-dos, where
  Space ticks, press **→**). Or rest the mouse on a page or a link: its icon, at the left of the
  name, becomes a small button that opens it beside.
- **Go on to another:** press another row, or use **↑** and **↓**. While you are in the page
  itself, **Ctrl+Shift+J** is the next page of the list and **Ctrl+Shift+K** the one before.
- **Follow a link** in it, and that page shows in the peek too. **Back** goes through the pages
  you saw in it, then closes it.
- **Make it wider or narrower:** drag its edge. Double-click the edge for the usual width.
- **Open it as the full page:** the second button in its bar, or **Ctrl+Enter** while you are
  in the bar.
- **Close it:** the first button in its bar, or **Esc**. A click in the page or beside it leaves
  it open.

A **center peek** shows the page over the middle of the window instead. Decks and diagrams have
no peek: they open in full.

### Always open in: for one page or project

**Always open in**, in the ••• menu of a page or a project, says how it opens every time: **Full page**,
**Side peek**, **Center peek**, **To the right** or **New tab**.

- On a page it counts for that page and every page inside it, at any depth. A link in the page
  opens the same way too, unless the page it goes to makes a choice of its own.
- On a project it is called **Pages inside open in** and counts for all of the project's pages.
  The project's own page always opens in full.
- The nearest choice wins: the page's own, then that of the page it is in, then the project's.
  **Same as above** takes a page's own choice away.

A click with a key still does what it says, and in an open peek a link stays in the peek.

### For everything else

**Settings → Pages → How pages open** has the ways for all other pages: for links, for pages in
views such as tables and the calendar, for the sidebar and for a project's overview. You can also
turn off the small button on pages, have every page open in a new tab, and choose whether
**Open to the right** adds a tab there or replaces the one shown. **Reset** puts the whole group
back, with **Undo** in the notice. A page picked in the search (**Ctrl+K**) opens in full unless
**Always open in** says otherwise for it.

## Arrange tabs, panes and windows

The row of tabs is the top of the window. Its right end always has the same buttons, and a panel
at the side opens below it. Drag the free part of the row to move the window, or double-click it to
make the window as large as the screen. On Windows the buttons to minimize, maximize and close are
in the row too.

- **Two pages side by side:** press **Ctrl+Alt+→**, or drag a tab to the right edge. Closing a
  pane's last tab closes the pane.
- **Move a tab:** drag it along the row or to another pane. Its menu has **Move tab left**, **Move
  tab right** and **Move tab to the other pane**.
- **Bring back a tab you closed:** **Ctrl+Shift+T**, as often as you need.
- **A second screen:** **Open in its own window** in a tab's menu shows a page, a whiteboard or a
  deck without the sidebar and the tabs. You can write in both windows.
- **Only the page:** **Ctrl+Shift+\** is focus mode. The same key or **Esc** ends it.
- **One tab only?** Settings → Appearance → **Hide the tabs while there is only one**.

Each vault has its own tabs. Open another vault and come back, and the window is as you left it.

### Keep a set of tabs

**Tab sets**, in the list of the arrow beside the **+** of a pane's tabs, saves the open tabs under a
name and brings them back together. Opening a set never closes what is open.

- **Save the layout too** keeps every pane, the sidebar and the panel.
- **Link to project** puts **Resume workspace** on that project's card and overview.
- **Earlier**, below the sets, keeps for seven days the tabs of a pane you closed and of the days
  before.

## Sub-pages

A page can hold other pages.

- **In the text:** type `/page`, then the title. The sub-page stands where you typed.
- **In the page's ••• menu:** **Add → Sub-page**.
- **In the sidebar:** the **•••** of a page has **Add a sub-page**, and a page dropped on the middle of
  another goes inside it.

Sub-pages that the text does not name are listed under it. A page with pages inside it is a
[project](projects.md): tabs with its tasks, a board, a timeline, its pages and a journal stand above
your text.

### Order of sub-pages

Sub-pages are listed alphabetically until you put them in an order of your own.

- **Drag** a sub-page to the top or bottom edge of another in the sidebar; a line shows where it
  will land. Drop it on the middle of a row to put it inside that page, or on the edge of a
  top-level row to take it out.
- **With the keyboard:** go to its row and press **Alt+Up** or **Alt+Down**.

Each move has **Undo** in the notice.

## Columns

Put blocks side by side. On an empty line type `/columns` and press Enter, or `/columns 3` for
three. Every kind of block works inside a column. There can be up to five, and a column cannot hold
columns of its own.

You can also make columns from blocks you have:

- **Drag** a block by its handle to the right edge of another block, or well past its left edge.
  An upright line shows where it will go.
- **From the block menu**, choose **Turn into columns**.
- **From the keyboard**, press **Alt+Shift+Right** to put a block beside the one above it (on a Mac
  press Escape first, then Option+Shift with the arrow).

To change them:

- **Move a block to another column:** drag it there, or press **Alt+Shift+Left** or
  **Alt+Shift+Right**.
- **Change the widths:** drag the thin line between two columns. With the keyboard, Tab to it and
  press Left or Right, or Home for equal widths.
- **Add or take away a column:** open the menu of a block in it and choose **Columns**. The same
  place turns everything back into plain blocks.
- Drag the last block out of a column and the column goes.

Where one of the columns would get too narrow to read, they stand one under the other. **Present this page** treats a set of
columns as one block.

In the file, columns are plain comments, so the page stays readable in any other editor. See [the
vault format](vault-format.md#columns).

## Widgets

A widget is a small live block in a page: a counter, a clock, a list of the to-dos that are due, a
calculator. Type `/widget` to see them all. The guide to [Widgets](widgets.md) says how to use and
change them.

## Page width

A page can be **Normal**, **Wide** or **Full** width. Wide suits tables and code and keeps
paragraphs readable; Full uses the whole pane.

- **For one page:** choose it in the ••• menu.
- **For every page:** Settings → Pages → **Page width**. A page's own choice wins, and **Use the
  default style** in its menu clears it.

## Fold a page's properties

Folded, the line **Properties** under a title says the first values. Click anywhere on the line, or
press **Ctrl+Alt+P**, to fold or unfold them. Your choice for a page is remembered on this computer,
and the file does not change.

Settings → Pages → **Properties on pages** sets how every page starts: **Shown**, **Folded** (as in
a new installation) or **Folded when more than 3**. **Fold properties on every page** in the
command palette clears every page's own choice.

## Split a page into sections

`---` on a line of its own starts a new section. Click the line for two small buttons, which
fold the section and present from there. Folding changes only how the page looks.

- **Present this page**, in the ••• menu under **Present & export**, shows one section at a time,
  full screen.
- **Sections layout**, under **View**, draws each section as a card, with a strip to jump to a
  section or move it.
- **Turn sections into a deck** makes [slides](slides.md) from them.

### From heading to heading

A page with two or more headings has a few short lines at its right edge, one for each heading. The
brightest one is where you are. Click them for the list of headings, and click a heading to go there.
In a wide window the list stays open beside the text, on every page, until you close it.

## The panel beside a page

The button beside the ••• menu, or **Ctrl+.**, opens a panel with what belongs to the page.

- **Details** has the page's **Properties**, its **Outline**, its **Links** and what there is to
  know **About** it. **+ Add** gives it a tag, a property or a comment. A click in the outline goes
  to that heading. [Find things again](search.md#see-what-belongs-together) says more about links.
- **History** lists who changed the page and when, for everyone, only you or only the agents. Pick
  an entry to see the page as it was. **Show changes** marks what that version changed, **Name…**
  gives it a name to find it by, and **Restore** brings it back, with **Undo**. **Exit history**,
  **Esc**, the Back arrow or closing the panel returns to your page as it is now.
  **Ctrl+Shift+Y** opens History at once.
- **Comments** has the notes about the page.

## Comment on a page

Comments are notes about a page that stay out of its text. Open the **Comments** tab of the panel,
or choose **Comments on this page** in the command palette. Select some words first if the comment
is about them, and write in the field of a section or of the whole page.

- **In the page itself**, select words and press **Ctrl+Alt+M**, or choose **Comment** in the bar
  over them. The words get a soft line, and the margin counts the comments of a line. A click opens
  a card to read, answer, correct your own words or resolve. **F8** goes to the next one.
- **Resolve** puts a comment away, and **Show resolved** brings it back. Comments are not deleted.
- When the words a comment was about are rewritten, it moves to **Detached**. **Attach here** pins
  it to the words you have selected now.
- In the sections layout, comments stand beside their section where there is room.

Comments are kept in a small file beside the page, and go with the page when it is renamed, moved
or put in the trash.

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
Obsidian does it. You do not see it on the page. The name stays with the block as you edit,
split or move it, and a copy of the block does not take it along. When a block is gone, its
links still open the page and say so.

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

## Pictures from the web

A page never loads a picture from the web by itself, because that would tell the site that you are
reading it, and when. In its place is a quiet box with these choices:

- **Show once** shows the picture until you close the page. Nothing is saved.
- **Keep in my notes** saves it in the vault's `assets/` folder and changes the link in the page
  to that file. One Ctrl+Z takes the change back.
- **Keep all** does that for every such picture of the page.
- **Open** opens the picture's address in the browser.

A picture inside a line of text is a small chip with the same choices in a menu. In a page shown
inside another there are only **Show once** and **Open**.

When you paste an article that has pictures from the web, one line offers to keep them. Go on
typing to leave them on the web. An address you put into an empty picture is kept at once.

The desktop app fetches the picture directly, without cookies and without saying which page it is
for. The site still sees your internet address, as with any visit. Pictures up to 20 MB are fetched
(PNG, JPEG, GIF, WebP, AVIF and SVG, whose scripts and outside links are taken out), and never from
this computer or the local network.

## The page menu

The ••• menu at the top right has everything that can be done with the page. **Copy link**, **Open
in** and **Always open in** come first, then font, text size and width, then **Duplicate**, **Move to…**, **Merge into…**,
**Save as template**, **Use as Home** ([Make Home your own](day.md#make-home-your-own)) and **Lock for agents**. **View** has ways to look at the page, among them its
**Markdown file**. **Present & export** has **Copy as Markdown**, **Print or save as PDF** and
**Export…**, which makes a PDF, a Word file, a web page or a Markdown file of the page ([What each export
keeps](exports.md)). Every action is also in the command palette.

## When something cannot be saved

What you type is saved as you go. When a file cannot be written, because the disk is full or the
vault's folder is away, KastenFlow keeps trying and says which page it is.

- **If you quit then**, KastenFlow names the page and asks: **Try again**, **Stay here**, or **Keep
  the words and quit**, which keeps them on this computer.
- **On a whiteboard**, words that were not saved stay where you wrote them, marked **Not saved**. A
  click on the mark tries again.
- **When the vault next opens**, also after a crash, a notice says that words were not saved, with
  **Look**. In the list, **Open** puts them back where they belong, **Copy** copies them, and
  **Drop** lets them go, with **Undo**. If the page changed too, in the same lines, your words come
  back in a copy beside it. **Words that were not saved** in the command palette opens the list
  again while there is something in it.
