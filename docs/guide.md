# KastenFlow user guide

KastenFlow is a desktop app for notes, projects and talks. Everything it
keeps is a plain file in one folder you choose, the *vault*, and every
change is saved in the vault's history.

- [The first five minutes](#the-first-five-minutes)
- [Back up to GitHub](#back-up-to-github)
- [Use on another computer](#use-on-another-computer)
- [Your vault](#your-vault)
- [A tour of the app](#a-tour-of-the-app)
- [Coming from another app](#coming-from-another-app)
- [Projects](#projects)
- [Slides](#slides)
- [Diagrams](#diagrams)
- [Reading PDFs and saved pages](#reading-pdfs-and-saved-pages)
- [References and papers](#references-and-papers)
- [Templates and starter kits](#templates-and-starter-kits)
- [AI in KastenFlow](#ai-in-kastenflow)
- [Quick note and the tray](#quick-note-and-the-tray)
- [The browser tab](#the-browser-tab)
- [Captures and the browser extension](#captures-and-the-browser-extension)
- [Connect AI agents](#connect-ai-agents)
- [Backup and restore](#backup-and-restore)
- [The command line](#the-command-line)
- [Updates](#updates)

Longer guides, one for each bigger feature:

- [Back up to GitHub](backup.md): the setup, sign-in choices, status, other computers
- [Your notes on your phone](on-your-phone.md): read and write quick notes from a phone's browser
- [Publish a page](publishing.md): a page, project or deck on the web, and taking it back
- [Plugins](plugins.md): draw.io, LaTeX and Browser
- [LaTeX documents](latex.md)
- [The chat panel](chat.md): selected text, chat history, switching pages
- [Agent modes](agents.md): Review everything, Balanced, Autonomous
- [Automations](automations.md): what KastenFlow does by itself, at a time or when a note comes in
- [Pages](pages.md): how pages open, columns, page width, folded properties, order of sub-pages
- [Keys while you write](writing-keys.md): what Enter, Tab, Backspace and the arrows do in each block
- [Tables and databases](databases.md): sub-items, grouping, bulk changes, paste, timeline, formulas
- [Presenting](presenting.md): full screen, two displays, links, the presenter view
- [Animations](animations.md): moving pictures you can stop and touch, on slides and pages
- [Widgets](widgets.md): counters, sliders, sums and lists in a page
- [Smart pages](smart-pages.md): pages that draw themselves from your notes
- [MCP tools](mcp-tools.md): everything agents can do

## The first five minutes

The first time, KastenFlow asks one thing: where your notes should be.

- **Make a new folder for my notes** makes a vault, with a starter kit if you like.
- **Open one I have** takes a KastenFlow vault, an Obsidian or Logseq folder, or
  any folder of Markdown notes. It says what the folder holds before it opens it.
- **Look around first** opens an example in memory. Nothing you do there is
  kept. **Make my own**, in the line at the top, goes back to the choice.

A new vault has **Start here** on Home: write a page, link two, catch a quick
note, start a project, make a slide, ask the assistant. Each step ticks itself
when you have done it, and **Show me** points at the place. Nothing is written
into your pages. The ✕ closes the list for good; the Welcome page stays under
**Help → Take the tour**, at the foot of the sidebar.

## Back up to GitHub

Back up your notes to a private GitHub repository of your own, so a lost or
broken computer never loses them. Open Settings → Backup and sync (the full guide is
[Back up to GitHub](backup.md)).

1. **Sign in.** Choose **Sign in with GitHub**. GitHub shows a code to confirm
   in your browser. Prefer another way? Paste a fine-grained token, or use the
   GitHub command line if it is already signed in on this computer.
2. **Make or pick a private repository.** KastenFlow can create one for you, or
   you can pick one you already have.
3. **Done.** Every change is backed up within minutes. The menu
   of the vault's name, at the foot of the sidebar, says when that last happened.

What to know:

- Your notes, whiteboards and their full history are backed up. Saved chats and
  app settings are not: they stay on your computer.
- Files over 100 MB are left out and listed, so you can see what was skipped.
- The repository must stay private. If it is made public, backup pauses until
  you make it private again.
- Nothing is ever force-pushed, so the history on GitHub is never rewritten.

## Use on another computer

1. On the new computer, choose **Restore from a backup** where you open a vault.
2. Sign in with GitHub and pick your notes repository. The folder you restore
   into must be empty.
3. Your notes come back with every page and their whole history.

Later, use **Get latest** to bring in changes made on the other computer. It
never overwrites: if both changed a page, the other version is kept beside
yours as a copy. Saved chats and app settings do not come along; set those up
again on the new computer. More ways to back up are under
[Backup and restore](#backup-and-restore).

## Your vault

- Pages, cards and journal days are Markdown files; tag databases are
  YAML; whiteboards are JSON Canvas. [The vault format](vault-format.md)
  describes every file.
- Each project is a folder of its own, with its pages inside.
- Every change is saved in the vault's history, so any change can be taken back.
  History and the trash are how things are removed; nothing is deleted outright.
- Open the folder in any editor. KastenFlow notices changes made outside it
  and keeps both versions if the same note changed in two places.
- Keep the vault out of folders a sync app copies, such as OneDrive,
  Dropbox, iCloud Drive or Google Drive. Those apps copy files while
  KastenFlow writes them, which can leave conflicted copies or a half-copied
  history, so KastenFlow warns when a vault is in one. For a copy in the
  cloud, use [Backup and restore](#backup-and-restore).

## A tour of the app

**Write.**
- Pages are made of blocks: type `/` for any block, including callouts, toggles, tables, code, to-dos and colours.
- Equations are TeX between dollar signs: `$E = mc^2$` in a line, `$$` on lines of their own, drawn with KaTeX. A price like $5 stays text.
- `[[` links a page, and `@` links a page or a day.
- Pages have covers and icons. A page's ••• menu gives it its own font, small text or a normal, wide or full width; Settings → Pages sets them for every page.
- A page's tags and properties sit under its title, and Add property starts one.
- Ctrl+F finds in the page you are on, and Ctrl+Alt+F replaces too; Replace all is one step Ctrl+Z takes back. **Aa** (Alt+C) matches case and **ab** (Alt+W) whole words. **+ sub-pages** looks through the page and every page inside it, lists them with the lines around each match, and replaces in all of them at once as one change you can undo from its notice; a title that holds the text gets **Rename…** instead.
- **Replace in many pages…** in the palette finds and replaces in a project or in the whole vault: you see every match with its new words beside it, untick the pages to leave out, and one Undo takes it all back.
- `@` links a day, a person, a page, a whiteboard, a deck or a tag. For a day, type it your way: `@friday`, `@next fri 3pm`, `@oct 12`, `@in 3 days` or `@14:00` write the day as a link and the time after it (`[[2026-10-16]] 15:00`), and the Calendar shows the time on that day. `@` in a page's title sets the page's date, shown beside the title.
- Paste a web address over selected text to link it. A long text or a whole article goes in a part at a time while you go on working, and one Ctrl+Z takes it back; its pictures are kept with the vault, and for those that are only links to the web one line offers to keep them too (see [Pictures from the web](pages.md#pictures-from-the-web)). Pasted into the title of a new page, its first line is the title and the rest goes into the page.
- **Copy link to this location** is in a heading's menu, on a PDF highlight and in a whiteboard section's menu. It copies a `kasten:` link that still opens the right place after the page is renamed or moved; following one only opens it, and one whose target is gone says so.
- `---` on a line of its own splits a page into **sections**. Point at a divider, or tab to it, for two small icons, fold and present, whose tooltips carry the section's name; folding changes only how the page looks, never the file. **Present this page** shows one section at a time, full screen. Go to another tab or follow a link in the middle of it, and the talk goes on at the same section when you come back within ten minutes. **Sections layout** (in the page's ••• menu, under View) draws each section as a card with an outline strip to jump to a section or move it, and **Turn sections into a deck** makes slides from them (see [Slides](#slides)).
- The **panel beside a page** (the button at the right end of the row above the page) holds what belongs to the page. **Details** has four groups that fold: **Properties**, **Outline**, **Links** and **About**; what a page does not have is not shown. **+ Add** gives it a tag, a property or a comment. The outline marks the heading you are reading, and a click goes to another. Links are one list with filters for links to the page, links from it, mentions, whiteboards and similar notes; **Link it** makes a mention a link, and its notice has **Undo**. The small graph is drawn when you ask for it.
- **History**, in the same panel, lists who changed the page, when and by how many words, day by day, with small saves close together folded into one. Show everyone's changes, only yours or only the agents'. Pick an entry to see the page as it was: **Show changes** draws what that version changed, **Restore** brings it back (with **Undo**), and a single part can be copied or put back on its own. **Name…** gives a version a name to find it by. **Back to now**, or Esc, returns to your page as you left it.
- **Comments** are notes about a page that stay out of its text. **Comments on this page** (the palette, or the **Comments** tab of the panel beside the page) lists them; on a page in the sections layout they also sit in a column beside the section they are about, when the pane is wide enough. Select some words if you want the comment to remember them, then type in the **Add a comment…** box of a section, or of the whole page. What you have not sent yet is kept for its page, also when you look at another page or restart the app. **Resolve** puts a comment away (**Show resolved** brings it back); there is no delete. A comment whose words were rewritten moves to a **Detached** stack, where **Attach here** pins it to the words you have selected (or to the section the cursor is in). Comments are kept in a small file beside the page (`name.comments.json`) and go with it when it is renamed, moved, duplicated, trashed or restored; Undo takes them along.
- `[@key]` cites a paper from your `.bib` files (`/citation`, or **Insert citation…** in the palette); the page shows the authors and year. See [References and papers](#references-and-papers).
- A whiteboard, a tag database or another page can sit inside a page (`/whiteboard`, `/database`, `![[Page]]`). Their buttons (Open, Present, Properties, New and the like) are small icons that appear when you point at the block or tab into it; each has a name for screen readers and a tooltip.
- Pages start blank, with just a title. On an empty page, type `/` and pick **Template…** to start from a template, or **Ask AI…** to draft it. See [Templates and starter kits](#templates-and-starter-kits).
- A new page is only a draft until you write in it: one you leave untouched leaves no file behind.
- **Ctrl+N** opens a small box for a quick note over whatever you are doing. Enter keeps it and you are back where you were, Ctrl+Enter keeps it and opens it, Shift+Enter starts a new line. Esc closes the box and asks nothing; what you typed is there next time. Tab goes round the places it can go: the Inbox, the page you are on, its project, today's journal. A pasted picture or file is kept in the vault and linked.
- **Every field for a note or a to-do reads the same words**: the box, Home, the Inbox, a project's to-dos, Tasks, `+` in Ctrl+K, and the browser extension. `Call Ana tomorrow 14:00 #work` is a to-do for tomorrow at two, tagged *work*. What was understood shows as small chips under the field before you press Enter; the × on a chip leaves that part as plain words.
  - `[]` or `todo` at the start makes a to-do; so does a day at the end.
  - A day is read at the very end: `tomorrow`, `friday 9:00`, `26 dec`, `every monday`. Put `@` before it to use it anywhere (`@friday`).
  - `#` offers your tags and `>` your projects as you type; `>Kiln` sends it to that project.
  - Anything it is not sure of stays the words you wrote, and it is all saved as plain Markdown: `- [ ] Call Ana @2026-12-26 14:00 #work`.

**Move around.**
- **Back** and **Forward** (the arrows above the page, Alt+Left and Alt+Right, a mouse's side buttons, or the palette) go through the pages you opened, wherever they opened. Back from a page that opened in a new tab, a split or the right pane returns to the tab it came from, and leaves the page's own tab open. In an open peek, Back goes through the pages you saw in it first, then closes it. A page comes back as you left it, scrolled to the same place with the cursor where it was; one you open anew starts at its top. Hold an arrow, right-click it, or press the down arrow key on it for a list of the pages, and choose one to go straight there.
- A click on a page opens it in full. To read through a list, press Space on a row: the page shows in a side peek beside the list, which makes room and goes on working, so another row or the arrow keys show the next page in it, and Esc closes it. The small button on a page or link under the pointer opens it beside too. **Opens in**, in the ••• menu of a page or project, chooses another way for it and everything inside, and **Settings → Pages → How pages open** for all the rest. **Open to the right** puts a page in the pane beside this one, as a tab next to those already there, or in place of the one shown if you choose so. See [How pages open](pages.md#how-pages-open).
- **Open in its own window** (a tab's menu, or the palette; **Own window** under **Open in** in a page's ••• menu) shows a page, a whiteboard or a deck in a window without the sidebar and the tabs, for a second screen. You can write in both windows: what one saves shows in the other. A link you follow there opens in the same window, with an arrow that leads back. The show of a deck starts from the main window.
- Drag a tab along the row, to another pane, or to the right edge to split; the others make room where it will land. **Move tab left**, **Move tab right** and **Move tab to the other pane** are in the tab's menu and in the palette, and you can give them keys. Closing a pane's last tab closes the pane. **Settings → Appearance → Around the page** hides the row of tabs while there is only one. Ctrl+Shift+T brings back the tab you closed last, then the one before it, also those of a pane you closed. They keep their pages to go back to.
- Each vault has its own tabs, favourites, recent pages and tab sets. Open another vault and come back, and the window is as you left it. How the app looks is the same in all of them.

**Plan.**
- Home is one short screen. At the top is a line to write something down: Enter keeps it in the Inbox, Ctrl+Enter opens it as well, and `/` at its start lists actions instead. Start it with `[]` and it becomes a to-do in today's journal. A day ("Friday", "in two weeks", "tomorrow 3pm"), a tag or a project in the words shows below the line before you press Enter, and can be left as plain words. Ctrl+Z takes back what was kept. Below it, **Go on with** shows what you last wrote in, or read for a minute: a page with the line you stopped at and its last "Next: …" line, a deck with its slide, a whiteboard, a PDF. A press opens it at the place you left it. The cross (**Not now**, Del) puts one away until you work on it again, and the pin (P) keeps one in front. What agents or another computer changed is not in it. **Today** lists the day's events and to-dos; **Move to today** takes along what is left from before. **Needs you** has a line and a button for each thing that waits for your answer: a page that could not be saved, a backup that needs you, changes by agents, a project due for a review, the Inbox. **Projects** shows up to five, each with its next step, which you can tick there. Last comes a page or highlight **From earlier**. ↓ from the top line goes through all of it, ← and → along the cards, Enter opens, Space opens beside, and C or `/` goes back to the top line. **+ New** and the customize button are in the row above the page: customize turns on more (pinned views, the week, recent pages, the next dates, the to-dos, the journal, favourites, whiteboards, decks), puts each in the wide or the narrow column, drag to put them in order, and **Reset to the usual layout** brings the usual set back. A layout you chose in an earlier version stays as it was.
- Every project page opens with its own home: a summary, a quick note, its pages, its whiteboards, to-dos and what changed lately. A kanban of its tasks and more sections are there to turn on.
- Tasks gathers every to-do from every page, and every page tagged `#task`, in one list: **Today**, **Upcoming**, **All**, **By project** and **Done**. The display button groups **All** by status, day, project or page, or shows the task pages as a board; the filter button narrows the list by place and day, and `/` finds by words. Type the next one on the last line of a group (C goes there): it goes to that page, project or day, and "Call Anna friday 3pm" gets its day. Space ticks, → shows the task beside the list, X picks, and S, D, M and T change the status, day, place and tag of everything picked, with one Undo. **Move to today** beside Overdue moves all that is late. End a to-do with "every monday", "every 2 weeks" or "every month on the 1st" and ticking it writes the next one.
- Wherever a day goes, type it as you would say it: "2 oct", "tomorrow", "next friday", "in 3 weeks", "24.12." or "24/12/2026" in the order you are used to. What was understood shows below before you press Enter, ↓ goes into the small calendar there, and Esc leaves everything as it was. Text that is no day is not saved: the field keeps it, marked in red, and says so. A day typed over one with a time keeps the time. In the date filters of **All notes** "1 sep" is the last 1 September, as they are about when a page was made.
- The Calendar is your notes by day: each day's journal, dated notes and to-dos, and the pages that mention the day, as a month (M), a week (W) or an agenda (A). Click a day to open its journal; its + adds a to-do, a task, a note or a page there. A press on the ring ticks a to-do, and dragging a to-do or a note gives it another day. One that repeats shows its next times faintly. By keys: the arrows go from day to day, Page Up and Page Down turn the page, T is today, C adds a to-do. Enter goes into a day, ↑ and ↓ go through what is on it, Alt with an arrow moves it, Space ticks it, Backspace takes a to-do's day away, and Esc goes back to the day. The week's **Hours** button (H) lays it out by the hour, with timed events and to-dos like `@14:00` on their hours, and its **Plan** button (P) shows the to-dos without a day beside it, to be dragged onto one.
- Subscribed calendars (the desktop app): Settings → Calendar → Subscribe… (or **Subscribe to a calendar…** in the palette) takes a Google, Outlook, iCloud or other calendar's `.ics` address (`webcal://` works too) and shows its events on the Calendar, in the journal's On this day and in Home's Today. They are read-only: nothing is written to your notes or sent back to the calendar. The address is a secret, since anyone who has it can read the calendar, so KastenFlow keeps it in your system's keychain. Click an event for its details; **Make meeting note** makes a page from your meeting template, with the event's link, only when you ask. Drag an event onto a day of the Calendar or of the journal (its list of days, its month, or its page) to make that note for that day, or press **Note for a day…** in the event's details: the notice has **Undo**, and the event itself never moves. The feeds are fetched through your computer's proxy settings, if it has any; a proxy that wants a sign-in or is down is said in words, without the address. A repeating event whose later runs were changed ("this and following events" in Google or Outlook) shows the new time from that day on.

**Think visually.**
- Whiteboards hold cards, stickies, sections, images and labelled arrows.
- Paste on a whiteboard (Ctrl+V, or **Paste here** in its menu) takes what you copied: pictures and files become cards, a web address a link, a link to a note its card, and other text a sticky, which **Split** in the notice makes one sticky for each part. It lands at the pointer, in a free place, and one Ctrl+Z takes it back. **Copy as an outline** gives the whole whiteboard as a list: every line, picture, file and connection, with the drawings it cannot carry counted in the notice.
- Sketch and diagram on them: a pen, an eraser and flowchart shapes, with straight, curved or elbowed arrows.
- Present a whiteboard: each section is a slide, shown full screen.
- Keys make things, and the right button pans.
- A whiteboard works without a mouse. Tab goes from one thing to the next and the arrows to the nearest one that way (Shift+arrows choose more); Enter writes in it, Space opens a card's page beside the whiteboard and closes it, Alt+arrows move it, Ctrl+Alt+arrows size it, `K` connects it to another (**Connect to…** in its menu or in Ctrl+K finds the other one by its name) and `J` goes along its connections. Esc lets go one step at a time. Ctrl+arrows move the view. A screen reader hears what each thing is, what it says, its colour, its section and its connections.
- To brainstorm, press `S`, write, and press Ctrl+Enter for the next sticky, as often as you like: they line up in rows of five. Tab while writing (or Ctrl+Shift+Enter on the whiteboard) makes one joined to this one, so ideas grow as a tree.
- A whiteboard keeps quiet while you work: choosing something shows one small colour dot (press it for the colours, or use the keys 1 to 9), the tools are a slim strip on the left that rests faintly until the pointer comes (the pen, the hand and what else goes on a whiteboard are under **More**), and `\` hides every bar. A double-click on empty space makes a card or a sticky, as you chose; **More** at the top right holds layout, brainstorm, find and the rest.
- A click on a whiteboard only chooses; a double click writes. A tap on **Space** or the open button shows a card's page beside the whiteboard, Ctrl+click opens it in a tab and Alt+click in a split. **Escape** in an open card goes back to the whiteboard.
- The connector (`L`) joins two things by a drag from anywhere on one to the other, or by a click on each. Let go on empty whiteboard, it makes a joined sticky there.
- Things you drag or resize line up with the edges, centres and gaps of what is around them. Hold **Alt** to move freely.
- **Ctrl+Z** takes back your own steps on a whiteboard, also after you were on others: the last ten whiteboards keep their steps while the app is open. A new card you undo, or leave without a word, takes its empty note along. What an agent or another app changed since stays as it is, and a notice names it.
- **Rename…**, **Duplicate**, **Move to project** and **Move to Trash** are in a whiteboard's menu in Whiteboards (••• or a right-click) and under the title of the open whiteboard. Links, embeds, cards on other whiteboards, favourites and open tabs follow a whiteboard that is renamed or moved, and the notice has **Undo**.
- A card on two whiteboards is the same note on both.
- **Stickies to notes.** Pick some stickies and press **N**: each becomes a note, where it stood, with its colour and its connections. **T** makes notes that hold a to-do instead, so they are in Tasks. **N** on cards turns them back into stickies; their notes stay in the vault. One Ctrl+Z takes it all back, and a new note you have written in since is kept.
- **Start from a template.** **New whiteboard** offers an empty whiteboard, sections, a weekly plan, a timeline, a retrospective and SWOT as small pictures. **Save as a template…** under **More** on a whiteboard keeps yours beside them, as a `.canvas` file in `templates/boards`.
- **A whiteboard as a picture.** **Save as a picture or PDF…** (under **More**, or in the right-click menu) saves the whole whiteboard, a section or what is picked as a PNG, an SVG or a PDF, light or dark, or copies it. A PDF can have each section on a page of its own.
- **The right panel** (Ctrl+.) lists a whiteboard's sections; click one to go there.
- Diagrams are flowcharts, architecture and sketches drawn in an editor of their own, shown as pictures in pages, slides and whiteboards. See [Diagrams](#diagrams).

**Keep a journal.** Today is a full page, with the days before it beside it. A day starts empty and fills as you write.

**Organise.**
- The **Inbox** holds what you caught and have not filed: the list at the left, the item at the right with its whole text. It is made to be sorted from the keyboard. `J` and `K` (or the arrows) move; `1`, `2` and `3` file the item in one of the places it probably belongs, worked out on your computer from its words, links and tags and from where notes like it are. `M` moves it somewhere else, `A` makes it a task with its text in it, `B` puts it on a whiteboard, `P` keeps it as a page, `Y` writes it into today's journal and then moves the item to the trash, `D` has it come back on a day (type `friday` or `2 oct`), Del moves it to the trash. Each of these takes the item out of the list and shows the next one; `T` adds a tag and leaves it there. `U` or Ctrl+Z undoes the last one and shows the item again. `X` or Shift with the arrows picks several, and every key then works on all of them. Enter opens the page, `C` goes to the quick note field, Esc lets go.
- Items you put off are a line at the end of the Inbox (**3 come back later**) that unfolds them. The item's **More** menu has its reading state (Unread, Reading, Finished), **Add to a collection…** for a collection that is made of tags, and **Keep as a note**; the Inbox's own has **Only this week**. A capture that leaves the Inbox for Pages is marked Filed, and a note keeps the address and the day it was caught. A page you saved before is said so under the title, with **Open**. **Sort the Inbox** in the palette goes to the Inbox with its first item chosen. In a narrow pane Enter shows the item and Esc goes back to the list. The keys are single letters: **Settings** can turn those off, and Ctrl+K then has the same in a menu.
- **All notes** finds anything by kind, tag, project and date. With no filter on, a search lists what stands on whiteboards and in diagrams under the cards. The **filter** button beside its search has all the filters, also the cards on no board and those with no links at all, and only the ones that are on show, as chips. Created and Updated take today, this or last week, this or last month, a month or a range (the search box reads `on:`, `created:` and `updated:` too), and **Group** heads the cards by type, project, tag, month or week.
- **Animations** in All notes shows every animation of the vault with its length and where it is used. `Space` plays it beside the list, `Enter` opens it, and right-click has the rest.
- **Search** (`Ctrl+Shift+F`, or **Search everything for …** in `Ctrl+K`) looks in every page, card and journal day, and lists each page with the sentences the words stand in. What is found **On whiteboards and in diagrams** comes below, and opening it goes to the very sticky or box. The filters under the field (kind, project, tag, changed) are written into it as `type:`, `project:`, `tag:` and `updated:`, so you can type them too, and **Save as collection** keeps the whole search. In a wide window the page of the chosen result shows beside the list, at the place that was found. ↑ and ↓ move, `F3` and `Shift+F3` go to the next and the previous result, Enter opens the page there and Space shows or closes the page beside. Pages that hold most of the words, but not all, come last under **Close matches**.
- The **sidebar** has Search and a new page at the top, then your views, then your pages. The grid button at its foot opens **All views**: every view there is, with a field to find one. Its pin keeps a view in the sidebar, and so does dragging it there. **Customize sidebar**, the quiet line under the pages, turns views and sections (Favourites, Recent, Projects, Studios, Pages and Folders) on or off and puts them in your order; **Recent** lists the last five pages and is off to begin with. The vault's name at the foot has the menu with the backup, another vault and **Settings**, and the question mark beside it the keyboard shortcuts and what is new.
- Click a page in the sidebar to open it, and the arrow that takes its icon's place under the pointer to unfold it. A project unfolds to its saved tables and its pages, pinned ones first. **+** on a row adds a page inside it, **•••** has the rest, and a double-click or `F2` renames it (Enter or a click elsewhere keeps the new name, Escape the old one). `/` in the list, or the small filter button beside the first heading, narrows it to what you type.
- Drag a page onto another to put it inside, or to a line between two sub-pages to put it there. A closed row opens when you rest on it, the list scrolls at its edges, and Escape lets go.
- Hide the sidebar with `Ctrl+\` for more room. Rest the pointer at the left edge of the window and it comes out over the page until the pointer leaves it. Drag its right edge to set its width.
- To work on several pages at once, tick the box that shows beside a page in the sidebar (or choose Select in its ••• menu, or press `X`), then click the others, from any project or the Pages list (Shift+click picks a run of rows). The bar that appears puts them in a view (a list, a table, a gallery or a board in a page) or inside a page, moves them to a project (`M`), adds or takes off a tag (`T`), adds them to a whiteboard or moves them to the trash (`Del`), all with one **Undo**. Escape stops picking.
- Tags become databases, shown as a table, a board, a list, a gallery or a calendar, with properties and relations. Drag pages from the sidebar, **All notes** or the Inbox onto a database (the label says **Add tag #x** before you let go), or press **Add existing pages** and pick them with the keyboard: the pages gain the tag and stay where they are, all as one change **Undo** takes back. A page the view's filters hide is said so, with **Reveal**.
- In a table view the **Tags** column shows each page's tags as chips and edits them: type a tag and press Enter, and **Create “x”** makes a new option from the cell. The column menu has **Options**, where you rename, recolour, reorder or remove options. A new name goes into every page that has the option, as one change with **Undo**. A page that holds a removed value keeps showing it, and cannot take a new choice for that property until you take the old value off or add it back as an option; the table says so. Option colours follow the option's place in the list, so reordering changes them. **New property…** adds a column; its name uses letters, digits, `-` and `_`, and starts with a letter.
- **Collections** keep a search under a name, in the `views` folder. In Search or **All notes**, search or filter and choose **Save as collection**, or open **Collections** (**Go to Collections** in the palette, or **All views** at the foot of the sidebar) and start from an example (Unprocessed captures, Captured this week, Recently changed research, Experiments needing review). A collection looks its notes up again each time it opens, so it follows your notes; "last 30 days" stays the last 30 days. Choose a note to preview it beside the list, tick several for the bar that tags, moves or trashes them (**All** also opens them in tabs or adds them to the AI context), and pin a collection to Home or to a project's page from its ••• menu.
- **Tab sets** (the layers button at the end of a pane's tabs, which shows when you point there or press Tab, or **Tab sets…** in the palette) save the tabs that are open under a name and bring them back together. **Save layout too** keeps every pane, the sidebar and the right panel; **Link to project** puts **Resume workspace** on that project's card and overview. Saving under a name that is taken replaces that set, and **Forget** removes one: both say so, with **Undo**. Opening a set never closes what is open, a page that was moved is found again, a page that is gone is named, and a web page loads only when you open its tab. **Earlier**, below the sets, keeps the tabs of a pane you closed, of a layout you replaced and of the days before, for seven days.
- The Graph (+ in the tab bar, or **Open graph** in the palette) draws the links between your pages, whiteboards and decks, and shows a link to a page that does not exist yet as a faint circle. Click a page to open it beside the graph (Ctrl for a tab, Alt for a split, Shift to stack), double-click empty space or click a faint circle to make that page, drag a page onto another to link it, and drag it onto empty space to make a page linked from it; Undo takes either back. Show the whole vault, one project, or the pages around one page, and filter by pages with no links, missing pages, kind or tag. Type a title in **Find** and press Enter to go to it, and Enter again to open it. **Graph around this page** and the Links tab's small graph show a page's neighbours.
- **Reviews** look back for you. **Daily review** covers today, **Weekly review** the last seven days with today the last, and **Review what changed…** in a project's **Review** menu everything in that project since you last marked it reviewed (a week, if you never did). Open the first two from the palette, or from Reviews in **All views** at the foot of the sidebar.
  - A review opens filled in, from the vault's own history and files: the pages written and changed, journal days, to-dos ticked, projects that moved on, and what agents changed. Below that are the open ends: to-dos whose day has passed, the Inbox's count, and pages begun and left. **Ahead** has what is due next, decisions (pages tagged `#decision`) and a few highlights to revisit. At most three plain questions follow, for you to answer or leave.
  - Everything is kept at first: untick what you do not want, and **Save as note** writes it as an ordinary page. Opening a review changes nothing; a page is written only when you press the button. **Mark the review done** only notes the day: in this window, or for a project on its own page.
  - It works without AI. **Write a summary** asks the assistant for a few sentences, only when you press it.
  - A vault that keeps no history shows the pages by the days their files name, without ticked to-dos and without who changed them.
  - A review you did not do is a date ("No weekly review since Oct 2"), never an error. Settings → Calendar → Reviews can turn on a quiet reminder banner on Home (off until you do).
- **Old notes come back** in two quiet places. Under a page, **May belong here** names up to three pages that share its telling words and are not linked yet: click one to open it, **Link** to link it at the end of the page, under Related, or the cross (**Not this one**) to never be offered that pair again. The line stays away while you type. Settings → Pages → **Pages that may belong here** turns it off. On Home, **From earlier** shows one page, journal day or highlight a day: first those of this day in past years ("3 years ago today"), otherwise a page or highlight you have left alone for a month. It stays the same all day, **Another** shows the next one, and the customize button or Settings turns it off.
- **Projects** (the grid button beside the sidebar's Projects heading, or **Go to Projects** in the palette) is one page of every project, as cards or a list, with each one's status, health, to-dos and next action. See [Projects](#projects).
- A project's page has its tasks, a board, a timeline, its pages and the views you add as tabs in one row; see [A project's page](#projects).

**Read.** Drop in a PDF to read and highlight it, and turn highlights into cards or a page of notes that link back to their place. [Reading PDFs and saved pages](#reading-pdfs-and-saved-pages) says what the reader can do. Choose **Clip a figure to the gallery** at the top of the reader and drag a box around a figure to keep it, at 300 dpi, among the vault's images. The picture remembers its paper, page and box, and the paper's citation key if you give one, so a slide that shows it can cite the paper. On a page you kept from the web (a capture or a clipped article), select words and choose **Highlight the selected words** in the palette, or the colour bar that appears: the highlight is kept in a small file beside the page (`name.highlights.json`) and travels with it like a comment does. If the page's text changes so that the words cannot be found again for certain, the highlight is listed as detached rather than guessed at. Keep the papers you read in [References and papers](#references-and-papers) and compare them side by side.

**Work with AI.** Ask about a selection while you write, explain it, chat about the page you are on, or brainstorm on a whiteboard. See [AI in KastenFlow](#ai-in-kastenflow).

**Present.** Slide decks are files in the vault like any note: build them, present them full screen and export them to PowerPoint. See [Slides](#slides).

**Settings.** Ctrl+, opens Settings, and so does **Settings** in the menu of the vault's name at the foot of the sidebar, or in the palette. It is a window over the app: what you had open stays as it was behind it, and Escape, the ✕ or a click outside closes it. If a form there holds something you have not saved, such as a key or an address, it asks first. The groups are on the left and one group at a time on the right; the arrow keys move between them. Type in the box at the top, or press `/` (Ctrl+F works too), to search every setting at once: the list shows how many each group has, the right side shows what was found with the words marked, and a click on a name goes to it in its group. The first Escape clears the search. It finds keyboard shortcuts by the name of their command too. A **?** beside a name explains it, a dot marks a setting you changed, the arrow beside it puts it back, and **Reset this group** puts a whole group back after showing what will change. The palette also opens a group or a single setting, for example **Settings: Appearance**. In a narrow window the list of groups comes first.

**From the keyboard.**
- Ctrl+K finds any page or command, and the words on whiteboards and in diagrams (a hit on a whiteboard opens it at that very sticky, section or link); it lists only what can be done where you are. Start with `>` to list commands alone. Start with `+` to keep a quick note without leaving where you are: `+ Call Ana tomorrow 14:00 #work` and Enter puts it in the Inbox, or in the project it names (`>project`); **Add a to-do** below it puts a to-do on that project's page, or else in today's journal. Each row shows the day, tags and project it understood. Ctrl+Enter keeps it and opens it; if it cannot be saved, the words stay in the field. **Keyboard shortcuts** (Ctrl+Shift+/, or `?` when you are not typing) shows every key, those of the view in front first, with a field to search them. Settings → Keyboard shortcuts changes them; when a key belongs to another command already, it asks before it moves the key.
- **Search** need not be exact. Capitals, accents and the order of the words do not matter, and the beginning of a word is enough. When few pages fit, words inside words count too ("flow" finds KastenFlow, and a word inside a Chinese, Japanese, Thai or Korean sentence is found), a word that is in no page is replaced by the nearest one that is, which the search tells you, and pages with most of the words come after those with all of them. Titles come before headings and headings before text, and pages you changed or opened lately come a little higher.
- To search for a phrase exactly as it is written, put it in quotes: `"old notes"`. To narrow a search, add any of these, together if you like: `tag:paper` or `#paper`, `project:photo-organiser`, `type:card`, `before:2026-10-01`, `after:2026-09-01`, `on:2026-10-06`, `created:2026-10`, `updated:2026-09-01..2026-09-30` and `under:` with a page's path, for that page and all below it.
- Search also finds text you removed from a page long ago: turn on **Also in old versions** in Search, and it stands under the other hits with its page, the day and who removed it, Enter opens the page's history there, and **Restore** puts it back (Settings → Privacy and safety → **Search in old versions** turns this off).
- Outside a text, press `G` and then a letter to go to a view: `H` Home, `I` Inbox, `J` Journal, `T` Tasks, `C` Calendar, `P` Projects, `W` Whiteboards, `S` Slides, `L` All notes, `D` Tag Database, `R` References, `A` Chat. If you wait after `G`, a small card lists them.
- When you have clicked something five times that also has a key, one line names the key, at most once a day. The counts stay on this computer. **Name the key of what I click** in Settings → Keyboard shortcuts turns it off.
- F6 goes from the sidebar to the tabs, the page, the panel, the chat and the notices, and Shift+F6 goes back; each remembers where you were in it. In a deck they go through the editor's own parts first. The first Tab in the window is **Go to the page**.
- F8 (or Ctrl+;) puts one or two letters on everything in view that can be pressed: buttons, links, tabs, rows, fields. Type them and it is pressed, so nothing needs a mouse. It works while you write, in a window such as Settings, in an open menu, with two panes and in a deck. Backspace takes a letter back; Escape, a click or a scroll takes the letters away. Settings → Keyboard shortcuts changes the key.
- In a menu, a letter goes to the entry that starts with it, → opens the menu beside an entry and ← closes it. Escape closes one thing at a time, and you are back where you were.
- Ctrl+Z in a page, on a whiteboard or in a deck undoes your last edit there, also when you went to another page and came back. A page that changed elsewhere in the meantime starts with nothing to undo, so that Ctrl+Z never puts your older text over it. Anywhere else it takes back the last thing you did in the window, such as a move, a rename, a tag, a property, a table's cell or a ticked to-do, up to twenty of them, and what you last wrote in the open page when that is newer; Ctrl+Shift+Z does it again where that is safe. If something changed since, it is left as it is and a notice says so. If an undo fails, it stays, and the notice has **Try again**. History still has every version.

**Bring your notes.** Choose **Import notes…** in the palette, or **Import…** in Settings → Vault. See [Coming from another app](#coming-from-another-app). An Obsidian vault can also be opened as it is, with its folders kept as folders.

**Keep an eye on things.**
- **Read aloud** (**Read this page aloud** in the ••• menu, the speaker over selected words, or the palette) has a voice of your computer read a page to you, with the sentence marked as it goes. Nothing is sent anywhere, and it shows only where the computer has a voice. See [Read aloud](pages.md#read-aloud).
- **Focus mode** (Ctrl+Shift+\\, or the palette) leaves only the page: the sidebar, the tabs, the row above the page, the right panel and the status bar go, and the text stays where it was. The same key or Esc brings them back.
- Settings → Appearance → **Around the page** sets how close the rows stand in the sidebar and in lists and tables (**Comfortable** or **Compact**), and whether there is a status bar.
- Settings → Appearance → **Easy to read** has stronger contrast, more space between lines and letters in pages, underlined links and larger buttons, with a sample to see them on.
- The vault's name at the foot of the sidebar has how your backup stands in its menu, and beside the name itself while there is no backup or something is wrong with it. The **status bar** always says it, at the foot of the window, with how many notes there are; it is off in a new installation and stays on if you had it. A problem always shows, in the row above the page when the sidebar is hidden.
- With the status bar on, one indicator shows the state of your vault: **Saved** (with when it was last backed up), **Saving…**, **Indexing…**, **Needs a look** (something is worked around: the settings file is damaged, a folder cannot be read, or a file is not in the history or the backup), **External changes** (a page has a second version), **Proposed** (agent changes wait for your review), **Stale**, **History is off** (it is damaged; click to put it right) or **Failed**; when more than one applies it shows the first and a `+` count. Click it to go to what needs a look: Review when changes wait for you, otherwise the health card below.
- A notice at the bottom right says what was done, with **Undo** where there is one. One that says something went wrong stays until you close it, with **Try again** or **Details** where they help; of several, the latest shows, and **Show** brings the others. The last twenty can be read again with **Show the last notices** in the palette, or from the small ⓘ in the status bar.
- Settings → Privacy and safety has a **Vault health** card with a line for each area: saving and indexing, history and backup, changes outside the app (second versions of a page: **Compare** shows both and keeps the one you choose), pages and folders that are in no list and why, proposed changes, references and files (broken links, missing pictures, damaged history; **Check now** runs the check), the pictures of diagrams, search by meaning, and whether the diagram editor and the browser, which some features need, are on. Looking at it changes nothing. A problem has a button to the item itself or to a preview of the repair, such as moving a conflict copy to the trash, making the page a broken link points to, drawing a diagram's picture again, or bringing a damaged history back; nothing is repaired until you confirm.
- A whiteboard, a deck or a diagram shown in a page gets a small **Updated** chip when it changes while the page is open; click the chip to put it away.

### Keys in lists

The same keys work in every list, table, gallery and board of pages. They act once the list has the focus: click in it, or press Tab until you are there.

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
| `S` `D` `M` `T` `Del` | Status, date, move, tag, and move to trash: for what is picked, or for the row you are on |
| `Ctrl+K` | Everything that can be done with it |

A key does nothing where the list has no use for it, such as `S` where the pages have no status. In a table, the arrows move from cell to cell, and the letters and `Space` act on a row only in the title column: in any other cell, typing changes the value, and `Ctrl+Space` picks the row.

To keep letters from doing things by accident, turn off **Single-letter keys in lists** in Settings, under the shortcuts. A letter then jumps to a name that starts with it. The arrows, `Enter`, `Space` and `Esc` always work.

### When something cannot be saved

What you type is saved as you go, and it is saved first whenever something else is about to change, move, export or hand on the page it is in. When a file cannot be written (the disk is full, the vault's folder is away), KastenFlow keeps trying and says which page it is.

- **Quitting waits for the save.** When it cannot be made, KastenFlow names the page and asks: **Try again**, **Stay here**, or **Keep the words and quit**, which keeps them on this computer. An update and opening another vault stop there instead, and name the page.
- **A whiteboard keeps them in place.** Words its file did not take stay on the sticky, the section or the line you wrote them on, marked **Not saved**. A click on the mark tries again, and moving things about does not lose them.
- **Words that were kept are offered when it next opens**, after a crash too: "Words from 2 pages were not saved last time", with **Look**. The list says where each is from and how it starts. **Open** puts the words back where they belong (in a copy beside the page when both changed the same lines), **Copy** copies them, and **Drop** lets them go, with **Undo**. Opening the page itself puts them back as well. **Words that were not saved** in the palette opens the list for as long as there is something in it.

## Coming from another app

Import brings in notes from Obsidian, Notion, Logseq, Roam, Evernote, Bear, Apple Notes, Heptabase, another KastenFlow vault, or any folder of Markdown files. Choose the app, and the view says how to get your notes out of it. Then pick the folder or the export file with **Browse…**, paste its path, or drop it on the window. A zip file does not need unzipping.

**Look first.** **See what would come in** shows how many pages, journal days, to-dos, pictures, files and whiteboards there are, where they will go, what will be changed on the way, and what cannot come over. Nothing is written until you press **Import**. The original is only read, never changed.

**One change.** Everything arrives as one project, in one change that **Undo** takes back whole. A page called **Import report** in the project keeps the list of what was changed and what stayed behind, with links to files no page uses, so none gets forgotten. A large import shows how far it is, and **Cancel** stops it with nothing written. It goes on while you open another view, and then stands in the row above the page or in the status bar. If the app or the computer stops in the middle, what was written so far is taken back the next time the vault opens, and you are told.

**What is not read is named.** Links in the folder that lead to another place, hidden files and folders, and `node_modules` are left out, and the report lists them. A web page (`.html`) becomes a page of its text; if it holds more, such as a form, a drawing or a script, the original file is kept and linked too. A note in an old text encoding and a damaged canvas stay as files of the project.

**Again later.** Import the same folder again and only what is new comes in, into the same project. A page that changed in the folder is brought up to date if you have not edited it here. If you have, yours stays, and the report names it. Pages you moved, renamed or put in the trash here stay as you left them. To bring everything in once more as a second project, give the project another name.

**What becomes of what.**

| From | What to know |
|---|---|
| Obsidian | Folders become pages with sub-pages, daily notes become journal days, canvases become whiteboards. Links, embeds, callouts and aliases work as before, in properties too. A link to one block (`^id`) becomes a link to its page that shows the block's words. Dataview queries and comments (`%%`) stay as text. |
| Notion | Export as Markdown & CSV. Pages keep their nesting, without the ids in their names. A database becomes a tag with its columns, and each row a page; numbers such as phone numbers and postcodes stay as they are written. A CSV file you attached to a page stays a file. Toggles and callouts stay. Dates you mentioned become links to days. |
| Logseq | Journal days and pages, with `___` in a name as a folder. Pages and days with nothing on them are named, not made. See the rule for outlines below. |
| Roam | Export all as JSON. Daily notes become journal days; outlines follow the same rule. Pictures stay on Roam's servers, as links. |
| Evernote | The `.enex` file of a notebook, or a folder of them. Pictures and files come along, with tags, dates, reminders and tasks; a task becomes a to-do with its due date. Encrypted text stays behind and is named. |
| Bear | Export as TextBundle to keep the pictures. |
| Apple Notes | A folder of notes exported as Markdown, HTML or text. |
| Heptabase | A backup: cards, whiteboards with everything in its place, and journal days. What was in its trash is named, not brought over. |

**Outlines from Logseq and Roam** are made into pages that read well, by one rule: each outermost bullet becomes a paragraph, and what is indented under it stays a list below it. A heading stays a heading, and a run of short bullets, to-dos or numbered steps stays a list. No words are lost. `key:: value` at the top of a page becomes a property. A `((block))` link becomes a link to its page that shows the block's words.

**To-dos** become `- [ ]` and `- [x]`. A to-do under way (`DOING`, `NOW`, `[/]`) starts with "Doing:", one that waits with "Waiting:", and one that was cancelled is ticked and starts with "Cancelled:". A deadline becomes the to-do's date, or the scheduled day where there is no deadline, with its time.

On the command line: `kastenflow import FOLDER` (add `--dry-run` to only look).

## Projects

A project is a folder with its own page; see [Your vault](#your-vault). The **Projects** page shows them all at once.

**The hub.**
- Open it with the grid button beside the sidebar's Projects heading, **Projects** in **All views** at the foot of the sidebar, or **Go to Projects** in the palette. Projects stand in a list under **Active**, **Paused**, **Done** and a folded **Archived**. A row has the project's next step, what is overdue, its health, how far it is ("12 of 30") and one day: when it is due, else its review day, else when it last changed. The to-do counts add the project's `#task` notes and its `- [ ]` lines. The **gallery** shows the same projects as cards; your choice is remembered.
- The **filter** button beside the search narrows the list by status (Active, Paused, Done) or to the archived projects; each choice says how many projects it stands for, and only the filters that are on show, as chips under the search. A few quiet counts beside it (overdue, reviews due, untouched for 30 days) narrow the list when you press one, and are not there when they count nothing. The search looks in titles and summaries, and the sort is pinned first and in your order, recently active, name, or overdue first.
- Click a project to open its page. The ••• button (or a right-click, or the menu key) opens it in a tab or to the right, or its overview, **Resume workspace** (when a [tab set](#a-tour-of-the-app) is linked to the project), sets the status or health, pins or unpins, moves it earlier or later (in your own order), starts a **New update**, offers the **Review** items below, archives, and moves the project to the trash. Changing a status, a health or the archive shows a notice with **Undo**.
- Drag a project within its group to give it your own order, or into another group to change its status or archive it. By keyboard: the arrows, Home and End move, Enter opens, Space looks at it beside the list, **S** sets the status and health, **D** the review day, **P** pins, Alt with ↑ or ↓ moves it in your own order, Del moves it to the trash after asking, **C** makes a new project and `/` goes to the search. In the gallery S, D and Del are in the ••• menu.
- **New project** takes a name and Enter, and you are in it with the cursor on its page. A row there offers a setup to start from (below); **More setups…** shows what each one makes before anything is written. What a setup adds is one change that **Undo** takes back. Projects on Home shows pinned projects first, then the one changed most recently.

**Status and health.** A project is **Active**, **Paused** or **Done** (a project with no status is Active), and may be **On track**, **At risk** or **Blocked**. Set them from the hub's menu, the chips on the project page's Summary card or the overview's header. They are ordinary properties on the project page (`status`, `health`, `next_action`, `last_review`, `review_after`, described in [the vault format](vault-format.md)), written in one change that Undo takes back; a status typed by hand that is not one of the three reads as *Other* and is left alone.

**Updates and reviews.**
- **New update** writes a dated page in the project from the *Project update* template (Progress, Decisions, Blockers, Next action), tagged `project-update`; the newest one is the project's last update.
- The **Review** menu on the overview's header and on a hub card pins the project's **next action** (you choose among its `#task` notes, soonest due first), **marks it reviewed** (and when to look again; the card then shows "Reviewed" and the day, until the next review comes due), or writes a new update, which also marks it reviewed. **Review what changed…** opens the project's own review: what was written, changed, ticked and moved on since the last one, by you or by an agent, with its open ends. A project whose review day has come shows a flag in the hub and in the weekly review.
- **Daily review** and **Weekly review** look back over the whole vault in the same way; see [A tour of the app](#a-tour-of-the-app).

**A project's page.** The row of tabs at the top is the same in every part of the project.

- **Overview** is the page itself: what you write, with the project's home above it.
- **Tasks** lists the project's `#task` pages and the `- [ ]` lines of its pages together. **Board** shows its tasks by status, and **Timeline** by their dates: drag a card to change either. **Pages** lists everything filed in the project: pages, cards, whiteboards, decks and diagrams. **Captures** shows when there are some, with **File here**.
- **Add view** adds a tab of your own: a table, kanban, timeline, gallery, list or calendar, of the project's tasks or its pages, with its own filter, columns and sort. A project keeps up to twelve. If a view needs a property the pages do not have yet, a button adds it. The views live in the project page's `overview` property, described in [the vault format](vault-format.md#a-projects-views).
- An empty project page offers three **layouts** as small pictures: **Board + notes**, **Timeline + tasks** and **Sub-pages in two columns**. **Change project layout** in the palette offers them later. A layout puts views beside your text in columns; what you wrote stays.
- From any page of a project, the **Project** tab of the right panel shows the project beside it: its status, progress, pinned pages, page tree and a quick add. You choose its sections and their order. The palette also opens it in a side peek or full size (**Open project overview…**).

**Setups.** When you start a project you can choose **Research** (research questions, a literature review with a reading list, a literature map, and `reading` and `experiment` tags), **Writing** (an outline, a draft, a style sheet and a structure board), **Presentation** (talk notes, a starter deck and a storyboard board), or **Blank**. A setup adds its pages, whiteboard and sometimes a deck inside the new project's folder, as one change, and never replaces a file. **More setups…** lists every file it will make. An agent can start a new project from a setup when you ask it to, but cannot add one to a project you have.

**Your own setups.** **Save as a setup…** in a project's menu keeps the shape of a project for the next ones. Tick what to keep: its pages, whiteboards, decks and diagrams. What lies directly in the project is ticked to start with. The properties and views of its tags and its default properties come along; its cards, comments and the text of the project's own page do not. Pictures and PDFs are not copied: the new project shows them from where they are. A project started from it gets copies of its own, with links between them that lead to the copies. Your setups are listed after the built-in ones, where you can rename them or move them to the trash.

**Studios.** A Studio is a project that an agent writes whole as a small web page, such as a dashboard or a tool, and that KastenFlow shows full view. **New Studio** asks for a name and a starter; the kind is chosen then and cannot be changed later. It runs in a closed box without a network, reads only the notes its manifest lists, and code an agent wrote runs only after you press **Allow to run**. See [Studios](mcp-tools.md#studios) for what an agent can do with one.

**Tidy or organise a project.**
- **Tidy this project…** (the ••• menu of the project's page under **Project**, of its card, or of its row in the sidebar; or the palette) finds pages that say the same, broken links, empty pages, pages without a place, very long pages and names that say nothing. It goes by rules on your computer and needs no AI.
- **Organise with AI…** in the same places asks the assistant, in a new chat, to read the project and to propose one plan: pages to move, rename, put inside another page, tag, merge or split, missing links, tasks to lift out. You need [an AI provider](#ai-in-kastenflow) for this one. An agent outside the app can propose such a plan too. **Look at the plan** on its card, in the chat or in **Review**, opens it.
- Both open the same window: the project as it is now beside how it would be after, and a list of the changes, each with its reason and a tick. Untick what you do not want; what depends on it is unticked too, and says so. Nothing changes before you press the button, in any [agent mode](agents.md), and **Accept all** in Review leaves plans out.
- What you ticked is made as one change that **Undo** takes back. Nothing is deleted: what is left over goes to the trash and is listed. Locked pages are left alone, and a page that changed after the plan was made is not touched and is named.

**A project to the trash, and back.** **Move to Trash** is at the foot of a project card's menu, of its row's menu in the sidebar and of the project page's own menu, and **Move a project to the trash…** is in the palette. A project goes whole: its page takes everything in the project's folder along (pages, whiteboards, decks, diagrams and every other file), and the sub-pages of its pages wherever they are filed. You are told what goes before it does ("ToolBIM, 5 pages, 1 board and 1 deck go to the trash"). **Undo** in the notice brings all of it back; so does **Restore** in the Trash view, where the project is one row with its counts. If another project has taken its folder meanwhile, it comes back beside that one, and links to it follow. Its places in Favourites and among the pins come back with it.

**Export and import a project.**
- **Export a project…** (the palette, a project card's menu, a project's row in the sidebar, or Settings → Vault) shows what will be written before it writes anything: the project's pages, whiteboards and decks, the pictures and PDFs they use with their highlights, the tag schemas their notes use, and the works they cite as a `references.bib`. Files that were brought into the project but that none of its pages links to are listed with a tick: they go along unless you take it away, and then the bundle says how many were left out. The history, `.kasten/`, the trash, chats and settings are never included. It writes into a new or empty folder outside the vault, with a manifest that records every file's size and checksum, so a damaged or edited bundle is refused on the way in.
- Import it from the Import view (kind *KastenFlow bundle*; `kastenflow import --kind bundle` on the command line). The preview lists what it will settle: a project folder that is taken gets a free name, notes whose ids already exist get new ones, a picture with the same name and different bytes comes in under a free name, a tag you already have is kept (with a warning) and a reference key that means another work is renamed in the project's citations. It is one change, and Undo takes it back. Agents cannot import a bundle.

## Slides

KastenFlow Slides is an editor for talks, lectures and reviews. A deck is one plain file, `something.deck`, in your vault ([the format](slides-format.md)), so it has history like your notes, moves with its project, and AI agents can work on it.

**Write a talk.** To think in words and not in boxes, choose **Slides → Write a talk**, or **Write this page as a talk** in the menu of a page you have. The slides stand beside the page and are made from it as you write: a heading starts a slide, short lines go on it, and longer sentences become your notes. **Another look** offers other layouts for a slide, **Present** shows the talk, and **Make a deck** turns it into a deck to finish by hand. See [Write a talk](presenting.md#write-a-talk).

**Make a deck.**
- Choose **Slides** in the sidebar, or in **All views** at its foot. The page starts with the deck you left, at its slide: **Enter** goes on with it. Under it stand your next talk, a row of designs to start from, and all your decks, the one edited last first, as cards or as rows. A deck that is open in a tab says **Open**, and a click goes back to it.
- **Start a deck** has a blank deck and real pictures of the designs, those you used last first: one press makes the deck and opens it, ready for its title. Under them are **Write a talk**, **From a page**, **From an outline** and **From PowerPoint**; **All designs** opens the window with every design, and **New deck** at the top has the same ways. A click on the heading folds the row away. A deck takes its name from the title of its first slide, and follows it until you name the deck yourself. A deck made outside a project goes in `library/`; one made in a project goes in that project's `decks/` folder.
- **Drop files on the page** to make decks of them: PowerPoint, PDF (a picture of each page, up to 300) and Markdown. You see what each will be first, and one **Undo** takes them all back.
- **The next talk.** Choose **Set the day of the talk…** in the menu of a deck and write it as you would say it, such as "Friday at 10, 15 minutes, Room 4". The page then shows how far off the talk is, whether it fits its time, when you last rehearsed it and what still needs a look, with **Rehearse**, **Present**, **Handout** and **PDF**. Name the file you were asked for, and **Hand in** makes it and says later whether the deck changed since. The day after the talk the page asks once whether to keep the version you gave. **Give again** makes a copy for another day.
- **Leaf through a deck** by moving the pointer across its picture; a click opens it at that slide. **Space** shows a deck large beside the list, where the arrows turn its slides. **Present**, **Rehearse** and **Export** are on the card, and in its menu.
- **Find** a deck by its name or its project; under the decks stand the single slides that hold the words. **Filter** narrows the decks by project, design or year, and once a talk was given by that too; the page says how many are left, with **show all** beside it. Slides you kept for use again have a section of their own at the end.
- By keyboard, the arrows go from deck to deck and on into the sections above, **Enter** opens a deck, **P** presents it and **R** rehearses it, **C** opens the designs, **/** goes to the search field and **Del** moves a deck to the trash. **X**, or the box on a card, picks a deck; Shift with a click or an arrow picks a run and Ctrl+A all of them. A bar then opens the picked decks beside, saves each as PDF or PowerPoint, moves them to a project, copies them, adds them to Favourites or moves them to the trash. A right-click on a deck has the same and **Rename**. A moved deck keeps its version history, its scripts, its notes and its conversation with the assistant, and the pages and whiteboards that show or link it follow; only a link inside another deck does not.
- **New deck → From a design…** opens a window with large pictures of the designs, most of them light and dark: Light and Dark (plain), Classic, Warm Paper, Academic, Lecture, Modern, Minimal, Bold and Report. Each is drawn with its own example slides, a short talk about the history of the bicycle with an agenda, pictures, a comparison, a table, a timeline, a chart, a quotation and references, which you keep, write over or delete; the notes of each slide say in a line how to use it well. **Show earlier designs** adds Serif, Pitch and Dark Studio, as they were. Under the designs, always in view, are the deck's name (leave it empty and the deck takes its first title), its project, the shape of the slides (16:9, 16:10, 4:3 or square), whether to include the example slides, and **Create**. The arrow keys go from design to design, and Enter creates the deck. **From a page** in the same window makes slides of a page's sections. A deck you already have keeps the look it was made with. The theme dialog (**Edit theme…**) shows the same designs; **Accent** there changes the one colour a deck uses, and darkens or lightens it when it would be hard to read, and **Fonts** has pairs that go together. Every design has nineteen layouts: title, section, agenda, text, title only, two columns, comparison, picture right, picture left, full picture, picture with caption, table, chart, big number, quote, code, references, thanks and blank. **Slide → Change layout…**, **Change background…** and **Edit theme…** change them; a theme sets the colours, fonts and text styles of the whole deck.
- **File → Page setup…** changes the shape of every slide later: 16:9, 16:10, 4:3, square, or a width and height of your own. The slides and the theme are refitted (type follows the width; pictures, turned things and circles keep their shape), and one undo takes it back. When you present on a screen of another shape the slide is shown whole and centred; the menu beside **Present** has the colour of the bars round it: black, the theme's background or its dark colour.
- **Your own layouts.** Design a slide, then **Slide → Save slide as layout…**: name it and say which elements are slots (a title, a list, a picture ...) that each new slide fills in; everything else becomes decoration drawn behind every slide of the layout, together with the slide's background. The layout appears with the built-in ones, as a live thumbnail, in the arrow beside **New slide** and in the layout picker. **Slide → Edit this layout…** opens it on the editor's own canvas (**Add slot** puts a title, subtitle, list, text, picture or caption where you want it, and setting type in a slot sets the type of every slide); **Done** changes the layout and every slide that uses it follows: slots you did not move move with it, slots you moved stay, and every slide keeps its words. **Slide → Reset slide to layout** puts a slide's slots back. **Manage layouts…** renames, copies, orders, edits and deletes layouts (a layout that slides use is deleted by moving those slides to another one) and marks the one that new slides start from; in the arrow beside **New slide** (or View → New slides) the third choice, **My default**, makes new slides start from it. **Design my blank layout…** is the quick way to give blank slides your own background, footer, logo or stripe. **Slide → Import layouts…** (also a button in Manage layouts…) lists your other decks, shows the layouts of the one you pick, and brings in the ones you tick together with the text styles they use, refitted if that deck has another slide shape. **Save slide as layout…** and **Reset slide to layout** are in the right-click menu of a slide and of the canvas too.
- **My layouts, for every deck.** **Save slide as layout…** asks where to keep the layout: **All my decks** (the default) or **This deck only**. A layout kept for all decks is a small file in your vault's `templates/layouts/` folder, and every deck lists it under **My layouts** in the arrow beside **New slide** and in **Manage layouts…**. Using one puts a copy in the deck, so the deck keeps working, exports and shares without your library; a layout you use twice is not copied twice. Colours and fonts are the deck's own, so a layout takes on the look of the deck it lands in. A copy stays as it is until you ask: **Update from My layouts** (in Manage layouts…) sets it to the library's version, and **Update My layouts from…** sends this deck's version back. A layout you made earlier can be added with **Add to My layouts**. **Take out** moves a layout's file to the trash; decks that have a copy keep it. Assistants see your library in `list_layouts` but never write it.
- **Icons, design ideas and blocks.** **Insert → Media → Icon…** lists the bundled line icons: search by name or by a word like "home" or "graph", pick a colour (the theme's or any) and a size, and a click puts the icon on the slide as a small picture. **Slide → Design ideas** (or the Design ideas tab of the side panel) shows four to six other ways to show the slide you are on, made from its own words and drawn as they would look: a list as steps, as columns, as a two by two or as a table, dates along a line, a short line as a quotation, a figure on its own, a picture larger or on the other side. One click does it, and one undo takes it back. Nothing is sent anywhere, and no AI is asked. Under them are ready-made parts (agenda, steps, timeline, comparison, 2 × 2, team, quote, key number) in the deck's type and colours; they are also under **Insert → Smart parts**, and the palette finds them.
- **Brand kit.** **Tools → Brand kit…** keeps a logo, up to ten colours, a heading and a body typeface and a theme to start from, for the whole vault or for the project the deck is in (a small file in `templates/brand/`). **Save and use on this deck** puts it on the deck in one step; new decks you make from a built-in design start from it (a template of your own keeps its look); **Check this deck for other colours** lists the elements that use a colour that is neither the brand's nor the theme's. In a deck of a project, **Use this look for the project** (in the Themes panel) keeps the deck's whole look there: new decks of the project start with it, and those that follow it are offered the new one when it changes. Assistants never write the kit.
- **Write with AI.** **Tools → Write with AI** asks the assistant to rewrite, shorten, turn into bullets or correct the words you have selected, to suggest a layout or write speaker notes for the slide, to build slides from a note (it writes an outline for you to read first and waits for your answer), or to check the deck (lint and a look at every slide). The assistant's tab opens and shows what it did; its changes are marked until you accept them, wait for your review where your agent mode says so, and are undone like the rest of its work.
- **Undo history.** **Edit → Undo history** lists the steps of undo, newest first, with the one the deck stands on marked: a click goes back to how the deck was after that step, and a step you went back over stays listed, dimmed, until you make a new change. The list starts empty when a deck is opened.
- **Rehearse with feedback.** At the end of a rehearsal the summary also says how many slides ran over or under their time and which were got through fast or slowly. The plan is each slide's share of the time you aimed for (a slide with more speaker notes gets more), or, if you set none, what its notes take to say at a steady pace.
- **Your own templates.** **File → Save as template…** keeps the look of a deck (colours, fonts, text styles, your layouts, the shape of the slides, and its slides as examples if you ask) as a file in your vault's `templates/slides/` folder. The New deck window lists them first, under **My templates**, where you can open, rename, copy or trash each one; **File → Look like another deck…** puts the look of a template, or of any other deck, on a deck you already have without touching its words, and shows every slide before and after first. Assistants can read your templates but never write them.
- The same editor works on a plain folder of decks without KastenFlow: see [Slides on the command line](#slides-on-the-command-line).

**Find your way.**
- A deck has the window to itself: the sidebar steps aside while you are in it and comes back afterwards (**Settings → Slides → Hide the sidebar in decks**; show it again in a deck and it stays). The first row has **Back**, the deck's name (click it to rename) with its star and a small mark for where saving stands, the menus **File** to **Help** and, at the right, **Assistant**, **Export** (every kind of file) and **Present** (its arrow lists the other ways to start). In a narrow window the menus fold into one **Menu** button and the buttons keep only their icons. With the keyboard, Alt and a letter opens a menu (F File, E Edit, V View, I Insert, O Format, D Slide, A Arrange, T Tools, H Help; on a Mac the keys are used for typing, so use the box below). The **Search** button (Ctrl+Shift+P, or Ctrl+K when nothing is selected) opens one palette that finds any command of any menu by its name, shows where it lives and its keys, and also lists what you can insert and the slides to go to by number or title; what you chose lately comes first, and `>` commands, `+` insert, `#` slides narrow it (Alt+/ opens it on the commands, `/` on what to insert). **Slide → Master…** gathers the background, the logo, which layouts show the theme's graphics and the slide numbers, and **File → Import → Markdown or a note…** makes slides from Markdown. **Keys while presenting…** in the menu beside **Present** lists the keys of a show.
- The row of tools under it says in words what you can put on the slide: **Text**, **Picture**, **Shape**, **Icon**, **Table**, **Chart**, **Diagram** and **More**, after undo and redo; at the right are **Layout**, **Theme** and **Design ideas** for the slide itself. It stays the same whatever you pick. In a narrow window the words give way to icons, and then the last tools move into a **⋯** menu.
- **What you pick brings its own tools.** A small bar appears at the picked thing with what is used most: size, bold and colour for words, crop for a picture, order, a link and more. It is gone while you drag or type. **Format options** has everything there is to set. If you would rather have the font, the size and the rest in the row above, as before, turn on **View → Formatting in the toolbar**.
- At the foot of the slide stand which slide you are on, such as "3 of 5", and the zoom; press the zoom for the other sizes and **Fit**.
- **See it as others see it.** **View → See it as…** shows the slide in greyscale, with green-blind or red-blind eyes, on a pale projector, or as small as it is from the back row. It is only a look: the deck, the show and what you export stay as they are. A chip above the slide says which it is; its cross ends it, and so does closing the deck.
- The colour menus show the theme's colours with shades (they follow the theme when it changes), a grid of standard colours, the colours you used lately and a box for any value, with a colour square and, where your system has one, an eyedropper that takes a colour from anywhere on the screen.
- **Format options** (**View → Format options**, the small bar's **More**, or Ctrl+Alt+O) opens a panel beside the slide whose sections fold and stay folded. Drag its left edge to make it wider or narrower (arrow keys work too, and a double click gives the usual width); KastenFlow remembers the width. The slide keeps most of a small window: in a low one the notes fold to their line, in a narrow one the filmstrip gets slim and then folds away, and at last the panel lies over the slide, which you can scroll sideways from under it. They come back by themselves when there is room; what you open meanwhile, with **View → Filmstrip** or a press on the notes, stays open. Right-click inside the panel for **Close panel** and a quick switch between its tabs. Drag across the letter beside a number (X, W, H …) to turn it like a dial; the arrow keys step it, Shift ten times as far and Alt a tenth. **Themes** shows every look as a small drawing of its title slide and the layouts of the deck's theme, and **Transitions** sets how the slide arrives (none, fade, slide or morph, and for how long) with a **Play** button, for this slide, every slide or the deck. **View → Compact toolbars** makes the bars a little smaller.
- **Speaker notes** sit under the slide; the strip above them folds them away. They are written like a page, with no style bar: type `- ` for a list, `# ` for a heading, `**bold**`, `*italic*`, `~~strike~~`, `==highlight==` or backticks around words, and the style appears when you close the mark (`***bold italic***` works too). The hint "Click to add speaker notes" goes as soon as you type anything. Ctrl+A in the notes selects the notes, not the slide. Presenter view shows them in the same style.
- **The dock.** **Assistant** at the top right and **View → Deck notes** open a full-height dock on the right, beside Format options. Drag its left edge to make it wider or narrower, or choose the same again to close it. **Deck notes** is a page for the deck's research and ideas, with no icons; a deck keeps one notes page, and if it cannot be opened the dock says so and offers **Try again**. Copy, paste and select all in the dock act on its text.
- **Slide tags.** Tag a slide from its menu, and the filmstrip can show only the slides with a tag; a slide you add stays visible while a filter is on.

**Edit.**
- **Write without the mouse.** A new slide (Ctrl+M) is ready to type on: the first letters are its title, on a blank slide too. **Enter** in the title goes to the text under it, **Tab** and **Shift+Tab** go from box to box, and in a list Tab moves an item in a level and Shift+Tab out. Shift+Enter starts a new line in a title. Press Esc, or click the empty slide, and letters are the one-key tools again. **`/`** on an empty line of a text box opens a list of what can be put on the slide: type a few letters, then Enter. An empty slide offers five layouts to start from; they go as soon as you type or add something.
- **What you add finds its place.** A picture, table, chart, code block, formula, part or pasted words go in the empty slot you picked, else in the first empty slot that suits them, else in the free place in line with the title, never on top of what is there; several pictures go side by side. What you drop or paste with the pointer over the slide stays where the pointer is, unless that is an empty slot, which takes it. Click an empty picture slot, or press Enter on it, to choose a picture for it. When you change the layout of the slide, what fills a slot goes where that slot is in the new layout; what you moved yourself stays where you put it.
- The filmstrip on the left lists the slides. Drag its right edge to make it wider or narrower, from 160 to 360 pixels (the arrow keys work on the edge too); KastenFlow remembers the width. Right-click the empty part of the filmstrip for **New slide**, **Paste** and **Add section here**. Drag to reorder (the slides go under the pointer and the others make room where they will land; a pull to the top or bottom edge scrolls the list); Shift and Ctrl pick several to move together. Up, Down, Home and End move through the slides, Enter adds one after the slide shown, and Tab goes on to the slide itself. Ctrl+M adds a slide and Ctrl+D duplicates one. **Slide → Skip slide** leaves a slide out of the show, and **Backup slide** files it under the slide before it, to be opened with the down key when a question calls for it. Sections group slides: add, rename and remove them from the filmstrip's menu, and fold them away.
- **Insert** adds a text box, image, shape, line or table. Drag to move, resize and rotate; guides snap; group, align, distribute and lock from **Arrange**, from the small bar over what you picked, or from the right-click menu. Drag a rectangle to select several (hold Alt to take anything it touches); it can start over an empty text slot, and a click there selects the slot. Double-click a group (or press Enter on it) to work on what is inside it; Esc goes back up. Slides in the filmstrip move to their new places when you drag them, and picking a transition in **Slide → Transition** plays it on the slide; it can also be set for the whole deck. Lists (Ctrl+Shift+8 and 7), links (Ctrl+K) and find and replace (Ctrl+F) work as in a document, and each action is one step of undo.
- **Tables.** **Insert → Table** asks for the size (it starts at 3 by 3, so Enter is enough), puts the table on the slide and opens its first cell to write in. Click a cell to pick it; Shift+click or drag across cells picks a block (a merged cell is always picked whole), and Ctrl+A picks them all. Double-click a cell, press Enter or F2, or just start typing to write in it. While you write, **Tab** and **Shift+Tab** move to the next and previous cell (Tab in the last cell adds a row), **Enter** writes the cell and goes down, **Shift+Enter** starts a new line in it, **Esc** or a click elsewhere leaves the cell with its words (Ctrl+Z takes them back). With cells picked, the arrows and Shift+arrows move and extend the pick, **Delete** empties the picked cells and keeps the table, **Esc** picks the whole table, and Delete then removes it. Right-click a cell, or open **Format options → Table**, to add a row above or below, a column left or right, delete rows or columns, **Merge** and **Unmerge** cells, and colour the picked cells. **Copy** puts the picked cells on the clipboard as tab-separated text, which a spreadsheet understands, along with the cells themselves for pasting into another table here. **Paste** takes cells from Excel, Google Sheets or any tab- or comma-separated text: only the words come across (a spreadsheet's merged cells arrive unmerged), written from the top left of the cells picked, with rows and columns added as needed. A paste that would cut through a merged cell of the slide is refused, and says which cells; unmerge it first. Every one of these is a single step of undo. Paint format and the highlight colour work on cells too.
- **Keys work as soon as a deck opens.** Delete, Undo, Copy, Cut and Paste act on the slide without a click first, and go on working after a dialog or menu closes, after a presentation, or after you come back from another window.
- **Move a block by its handle.** A small four-arrow chip sits at the top-left corner of the selected block, and a lighter one appears when you point at any block; it stays put while you type in a text box. Drag it to move the block (snapping and guides work as usual). The arrow keys nudge by 1 and Shift with an arrow by 10; a run of taps is one step of undo.
- **Move, copy and look about.** Hold Alt or Ctrl (Cmd on a Mac) while dragging to leave the block where it is and put a copy where you let go; Shift keeps a move to one direction, resizes with the ratio and turns in 15° steps, and Alt on a resize works from the centre. Esc during a drag puts everything back. Ctrl+wheel or a pinch zooms about the pointer; the zoom menu, Fit and the zoom keys glide, and keep the place you are looking at where it is. Scroll with the wheel, or hold Space (or the middle button) and drag to move the slide about; dragging a block to the edge of the window carries the slide with it. Undo, redo, align and distribute glide the blocks to where they go. A first click only selects a text box, a table or a locked block (so Delete removes it and never erases words); click it again, double-click it, press F2 or Enter, or just start typing to write in it. Click the same spot again to step down to what lies underneath, or choose **Select behind** in the right-click menu; a locked block can be unlocked from its own menu, and **Unlock all on slide** is in the menu of the empty slide. A picture, video or web page keeps its shape when you resize it; hold Shift to stretch it. A new text box stays where you put it even when you leave it empty, with a faint dashed outline and "Click to add text" while you edit (nothing shows when you present), and the deck check lists it until you write in it or delete it.
- **Add with one key.** With the slide in focus (not while you type in a text box) press **T** for a text box at the pointer, ready to type, **R** for a rectangle, **O** for an oval, **L** for a line, **A** for an arrow (drag to draw them) and **I** for the image gallery. The keys are shown beside the items in **Insert** and in **Help → Keyboard shortcuts**.
- **Paint format and highlight colour.** Paint format (**Format → Paint format**) copies the look of what is selected and paints it on something else; its keys are **Ctrl+Alt+C** to copy and **Ctrl+Alt+V** to paint, and it paints table cells and whole tables too. **Highlight colour** in **Format** shades the words behind them in a theme colour or any colour you choose, paint format carries it, and PowerPoint gets it as a text highlight. A deck that uses a highlight colour (or linked citations, below) is saved in deck format 2, which a KastenFlow older than 1.2 cannot open; a deck that uses neither is saved exactly as before.
- **Small aids.** Drag a rectangle from the grey around the slide to select what it touches. While you move or resize, a readout shows the position or the size. Hold **Alt** over another block to see how far it is from the one selected. A shape you add lands where you last pointed on the slide, snapped. The outline is ready to type in when it opens: Enter goes from a title to its text, Ctrl+Enter adds a slide with a title and a text, and a list pasted in a title becomes slides, with the lines under each as its text (two lines of one heading stay in the title). A slide pasted into a deck of another shape is scaled to fit.
- **Select all** (Ctrl+A) does what fits where you are: every element on the slide, all the text in a text box, the whole outline in the outline view, every slide in the filmstrip or grid. Text you only read, such as lint messages, dialogs and references, can be selected with the mouse and copied.
- **Clicking away lets go.** A click on empty space of the slide, on the grey round it, or on the bare part of the top bar lets go of what is selected; with a text box open, one click outside ends the typing and lets go too (Shift or Ctrl with the click adds instead, and never lets go). Esc leaves the text box and, pressed again, lets go of the block. A click on a slide in the filmstrip or the grid leaves the blocks on the slide; a click on the empty space of the list, or on the slide, takes several picked slides back to the one shown. The name of a section in the filmstrip picks the slides in it (its arrow folds it).
- **Copy, cut, paste and duplicate.** Ctrl+C, Ctrl+X and Ctrl+V (Cmd on a Mac) work wherever the focus is in the editor, with no permission to ask: on the blocks of the slide when the slide, a toolbar button or a panel has the keys, and on the slides when the filmstrip or the grid has them; in a text box or a field they are the text's. A paste lands 16 down and right of the blocks it copies on the same slide, each further paste 16 more, and where they were on another slide or in another deck; **Paste in place** (Ctrl+Shift+V) keeps the place, and a cut comes back exactly where it was. Ctrl+D duplicates blocks or, in the filmstrip, slides; the right-click menus and **Edit** have them all. Copy in one deck and paste in another. A picture, plain words or the words of a web page pasted from another program become a picture or a text box where the pointer is, or find their own place when the pointer is not over the slide. A slide takes up to 50,000 characters at once; KastenFlow says so when a text is longer, and leaves the slide as it was. Pasted slides go after the slide picked and keep their notes, look and transition; a section that began at a copied slide begins at its copy when that does not cut another section in two. Dragging slides in the filmstrip or the grid with Alt or Ctrl held copies them where they are put down.
- **Full screen** (**View → Full screen**, or Ctrl+Alt+F) gives the whole app window to the deck: KastenFlow's sidebar, tabs and chat dock go away and the editor fills the window, so you can just work on the slides. In the desktop app the window itself goes full screen too. Press Esc (when nothing else is being cancelled), **Exit full screen** at the top or Ctrl+Alt+F again to come back. Ctrl+Shift+F stays KastenFlow's search over everything.
- **View → Speaker notes** shows the notes under the slide. **View → Views** switches between the slide editor, an outline you edit as text, and a grid of all the slides. **Format options** (Ctrl+Alt+O) opens the details of what is selected.

**Parts that draw themselves.** Insert a **Code block** (coloured for many languages, with lines to bring into focus one at a time), a **Formula** (LaTeX), a **Conversation**, **Token probabilities**, a **Card grid**, a **Citation…**, a **Step label**, an **Embedded page…** or a **Video…**. Each stays editable in the Format panel and goes to PowerPoint as ordinary shapes and pictures. **Arrange → Ungroup to shapes** turns one into plain shapes when you want to draw on it. A formula can use [maths commands of your own](latex.md#your-own-maths-commands). A **Chart** can be bars, stacked bars, a line, an area, a pie, a doughnut, points, or bars and a line; Format options has its numbers, the titles of its axes and how its numbers are written.

**Steps.** A slide can build up in steps. **Slide → Steps** turns a list into steps that reveal one by one, walks a highlight through the elements, or spotlights one at a time; the Steps panel (**View → Steps**) shows every element against every step. A code block with lines in focus gets a step for each. A slide with the Morph transition (**Slide → Transition…**) glides the elements it shares with the slide before to their new places.

**Present.**
- The **Present** button at the top right, or **View → Present** (Ctrl+Enter), shows the deck full screen from the current slide; the arrow beside it lists the other ways to start. **Present from beginning** (Ctrl+Shift+Enter) starts from the first slide, and **Presenter view** (Ctrl+Alt+Enter) opens a second window with your notes, the next slide, a clock and a timer. **Scroll view with notes** lists every slide with its notes on one page.
- The keys: → or Space for the next step and then the next slide, ← or Shift+Space back, ↓ and ↑ into and out of the backup slides, O for an overview, a number and Enter to go to a slide, B for a black screen and W for a white one, L for a laser pointer, P for a pen, F for full screen, S for the presenter view, ? for the list, Esc to leave. [Presenting](presenting.md#keys-during-the-show) has all of them. Click a picture to see it large. Embedded pages run live, videos play, and [living animations](presenting.md#living-animations) can be used while you talk.
- **Rehearse.** The arrow beside **Present** → **Rehearse** (also in the **View** menu) opens the presenter's view with a clock on: it times every slide and step while you talk through the deck. Nothing advances by itself; the clock only watches. The rehearsal bar has **Pause**, **Resume**, **Restart** and **Finish**, and the summary at the end lists each slide's time next to your previous run. **Past rehearsals…** lists the runs kept for the deck. They are kept on this computer, not in the vault, and a run made before you changed the slides is marked outdated.
- **Web pages.** A web link followed in a presentation opens the page in a peek over the slide; drag its edge to make it wider or narrower. The icons at the top of the peek are Back, Forward, Reload, Side or middle, Full screen, Open externally and Close. **Esc** steps back one level at a time (full screen or middle, then the side, then closed) and never moves the talk; closing the peek puts you back on the same slide and step. In the editor, **Preview live** on an embedded web page (its chip, the right-click menu or the Menus box) shows the page in the same peek beside the slide.
- In the desktop app these pages are shown by KastenFlow's browser, so **Settings → Browser → Use the browser** must be on. When it is off the peek shows a card with **Turn on web previews** (Settings opens over the app, which you see once you leave a full-screen show) and **Open externally**. A page that cannot be shown (for instance an address the browser refuses to open) or that is slow to load says so on a card with **Open externally**; nothing is taken away after a few seconds. With no connection, the browser's own error page is what shows in the peek. KastenFlow does not take a picture of a web page by itself: the poster a slide shows for an exported page is a picture you choose.

**Export and print.** **File → Export…** has every kind of file in one place, with a preview of its pages: a **PDF** whose words can be searched and copied, with working links and a list of the slides; a **Handout**, a PDF for paper with each slide and its notes, or 2, 3 (with lines to write on) or 6 slides to a page; **PowerPoint**, where you choose whether steps become animations, a slide each, or only how they end; **Pictures** (PNG at 1×, 2× or 4×, for each slide or each step); one **Web page** (.html) that plays offline; and a Markdown **Outline**. Your choices are there again the next time. Slide numbers are the same in every kind. **File → Print…** prints it. While a file is being made, a ring in the top bar shows how far it is, and the cross in the ring cancels it. Before an export KastenFlow looks for pictures the deck uses that are not there any more, and asks only when it finds one: each is listed with its slide and a **Show** that goes there, and **Export anyway** always goes ahead. Everything else that may be wrong with a slide is in **Tools → Lint**. A show starts at once, without a check; **Tools → Check before presenting…** opens a panel that lists what to put right before a talk and keeps up while you work. [Presenting](presenting.md) says more about it.

**Import.** **File → Import slides from PowerPoint…** reads a `.pptx` and asks whether to add its slides to the deck, replace the deck with them, or bring them in as a new version of a deck you took to PowerPoint and edited there (what is still in the file keeps its place, what is new is added, and slides the file lacks stay). Runs of similar slides can be collapsed into steps. Bar, line and pie charts become charts of the deck. What KastenFlow cannot draw, such as a diagram, is kept as it was and written back untouched, and the import lists what it could not keep exactly. It is one step of undo.

**A deck from a page.** **Turn sections into a deck** in a page's ••• menu (or **Turn this page's sections into a deck** in the palette) first opens a storyboard: a row for each slide the page's sections would make, with a picture of the slide as it will look and its words beside it. Type in the title, the point and the lines where they stand: Enter makes a new line, Tab moves it deeper, and the picture follows. Point at a row for its actions: pick a **layout** from small pictures of this slide, move it up or down (Alt+↑ and Alt+↓), split it at the cursor (Ctrl+Enter), merge it with the next, or leave it out. On a picture the arrow keys go from slide to slide, M merges and X leaves out. Ctrl+Z takes back one thing at a time. Choose the deck's name, project, template and slide shape; **Make the deck** builds it and lists anything left out. The slides remember the section they came from. When the page changes later, **Tools → Review sources…** compares every slide with its section: slides you have not touched can be updated, and a slide you edited is kept as it is or replaced, as you choose. An update changes a slide's body, not its title or notes.

**A talk from a project.** **Make a talk from pages…** in a project's menu (or **Make a talk from pages of this project…** in the palette) makes one deck of several pages. Tick the pages, then untick the sections you do not want; the count of slides is shown, with a note when it is a long talk. **Next** opens the same storyboard over all of them, with a section slide to open each page. Every slide stays linked to its own page.

**Every deck at once.** **Turn off slide numbers in every deck…** (the palette) lists the decks that show slide numbers and turns them off in all of them as one change, with an **Undo** notice that puts every deck back. If one of the decks changed while the list was open, none is changed.

**Check the deck.** **Tools → Lint** looks for what goes wrong on a screen: text that does not fit its box, is too small or too pale, things off the slide, overlapping or almost aligned, empty placeholders, pictures without a description, missing fonts, too many words, thin margins, steps that show nothing, citations that name no work, and things PowerPoint would draw differently. The dialog lists them and jumps to each. When a list or a table is too much for its slide, **Split in two** moves the second half to a new slide under the same title. Nothing warns you on its own while you work; if you want a badge on each thumbnail that counts what is wrong, switch on **View → Lint badges** (KastenFlow remembers the choice on this computer).

**Images and the gallery.** Every picture you paste, drop, clip or import is kept once, in the vault's `assets/` folder, and any page, whiteboard or deck can show it. Nothing is ever deleted for you: a picture that nothing uses stays where it is.
- Where a picture came from is remembered. Beside each picture, in a hidden `.meta` folder, a small file records its name, size, when it came in, how (pasted, a file, clipped from a paper, made by an agent, or brought in from PowerPoint) and who added it. You can give it tags, a caption and a citation key. Pictures that were there before are listed as they are and get their file when you first change something about them.
- The same picture is one picture. Paste the same image twice, or drop a file you already have under another name, and you get the picture you already have, not a copy.
- Open the gallery from a deck with **Insert → Image → Image from the gallery…**. It lists every picture in the vault, newest first, as small thumbnails. Search finds a name, a tag, a caption or the title of the paper a figure came from. The filters show pictures in **This deck**, **Recent** (the last two weeks), **Agent-made**, **From papers** and **Unused**.
- Double-click a picture (or press Enter, or choose **Add to slide**) to place it in the largest free part of the slide. Drag it onto the slide to place it where you let go, or onto an empty image placeholder to fill it. Paste a picture into the gallery, or drop files on it, to add them.
- Choose a picture to see the notes, whiteboards and decks that show it; a slide of the open deck is a link that jumps to it. "Unused" only filters: it never deletes.

**Papers and citations.** Keep the bibliographies of your papers in `.bib` files anywhere in the vault. **Insert → Citation…** finds a work by key, author, title or year and adds it to the slide's footer as "Vaswani et al., 2017 (NeurIPS)", as a number, or as a full reference; a slide made of a citation list prints every work the deck cites, in order. A key that names no work is marked, and the lint says which work it may be. Select the citation and turn on **Link each work** in its Format section to make every work a link to its DOI (or its web address, or its arXiv page); the link shows in the editor, in the show and in exports. Add and edit the works themselves in [References and papers](#references-and-papers). In the PDF reader, choose **Clip** and drag a box around a figure to keep it at 300 dpi, with its paper, page and box remembered; placing it on a slide adds the paper to that slide's citations.

**Work with AI.** The deck tools are part of KastenFlow's MCP server (see [Connect AI agents](#connect-ai-agents)), and the chat can use them too: an agent can outline a deck, build slides and diagrams, fill and reshape tables (set cells, add and delete rows and columns, merge cells), place pictures, cite works and check the result with the lint. Its changes are saved in history like any other. Over MCP a small edit goes straight in (the app's own chat holds its changes for your review first: see [AI in KastenFlow](#ai-in-kastenflow)); taking many slides out (removing them, or emptying them) waits for your review (`guardrails.max_slides_removed` in `.kasten/config.yaml`, 3 in ten minutes by default) with the slides before and after side by side, and **undo session** takes back everything a session did. [skills/kasten-slides/SKILL.md](../skills/kasten-slides/SKILL.md) teaches Claude Code the loop: outline first, then build, look and mend until nothing is an error. After building a deck the agent gets a small picture of every slide and a list of what looks wrong, so it can mend it before you look. **Tools → Write with AI → Improve the design of this deck** asks the assistant to restyle slides without changing a word or a number, and shows each slide before and after to keep or undo.

**The assistant tab.** **View → Assistant** (or **Assistant** at the top right) opens KastenFlow's chat beside the slide. It knows which slide you are on and which elements you have selected, so "tighten this" and "add a diagram that shows the loop" mean what you are looking at. Each deck has a conversation of its own, saved with your other chats: start a job, go to another deck or page, and come back to find the conversation, its plan and its answer where you left them, and it keeps working while you are away. What it changes waits as a preview you can apply or discard (see [AI in KastenFlow](#ai-in-kastenflow)); once applied it is one session you can take back with **Undo this chat's changes**.
- **Stars mark the assistant's work.** Whatever an assistant makes or changes in a deck, from this tab or over MCP, carries a small star until you accept it or change it yourself: one in the corner of the element, and one on the slide's thumbnail in the filmstrip. Right-click an element and choose **Accept**, or use **Accept all** in the tab or in the **Tools** menu. Changing an element yourself takes its star off. An assistant cannot accept its own work. The stars are kept in the deck file (see [the format](slides-format.md)); they never show when you present or export.
- **A deck from a note.** Ask for a deck from one of your notes, or from several in one go with a section slide for each (the `deck_from_note` tool): its headings become slides, its lists the slides and its prose the speaker notes, and its pictures and the works it cites come along, with the notes it links to as sections when you ask. Then refine it slide by slide.

### Slides on the command line

The `slides` program works on decks in any folder, with or without KastenFlow. It is built from the source for now (`cargo build -p slides-cli`; build the page it draws with first, `node scripts/build-render-page.mjs`, to have `render` and the PDF, PNG and web page exports):

```sh
slides new talk.deck --title "My talk"        # a deck with a title slide
slides dev ~/talks                            # edit the folder's decks in your browser
slides outline talk.deck                      # the deck as a Markdown outline
slides lint talk.deck                         # what is wrong; exits 1 on errors
slides export talk.deck -o talk.pptx          # PowerPoint; -o talk.pdf, .png or .html draw it with Chrome or Chromium
slides render talk.deck --grid -o grid.png    # a picture of every slide (Chrome or Chromium)
slides import old.pptx -o old.deck            # from PowerPoint
slides mcp --folder ~/talks                   # the deck tools for an AI agent, over stdio
```

Drawing runs the browser in its sandbox, which is what keeps a damaged picture in a deck from taking it over. As the administrator (root), and in some containers, the sandbox cannot start; the command then says so and names `SLIDES_RENDER_NO_SANDBOX=1`, which runs the browser without it. Set it only where the container or machine is itself the boundary you trust. The browser is driven over a port on the machine's own loopback interface, so on a computer you share with people you do not trust, draw inside your own container.

## Diagrams

Diagrams are flowcharts, architecture drawings and sketches. Choose **Diagrams** in **All views** at the foot of the sidebar (pin it to keep it at the top), then **New diagram**, drop a `.drawio` file on the view, or choose **Import…**.

**Two files, one diagram.** A diagram is `something.drawio` in your vault, the editor's own XML, readable in a diff and by agents, with `something.drawio.svg` beside it, an ordinary picture of it. Pages, slides and whiteboards show the picture, so nothing needs the editor to *see* a diagram. The two move, rename, duplicate, go to the trash and come back together, and links to a diagram follow it when it is renamed or moved. A diagram made in a project goes in that project's `diagrams/` folder; otherwise in `library/`. [The format](vault-format.md) describes both files.

**The editor is an optional download.** It is draw.io (diagrams.net), an open source editor by JGraph Ltd, and it is not part of KastenFlow. **Install diagram editor** in Diagrams (or in Settings, Plugins) downloads one pinned version, about 48 MB, from GitHub once, checks its size and checksum, and keeps it in KastenFlow's data folder, never your vault; **Remove** deletes it again. Until it is installed you can still look at diagrams, move them, export their SVG picture and show them in pages and whiteboards; drawing and changing them, and their PNG pictures (for a slide, or **Export as PNG** and **Copy as image**), need it. It runs in a sandboxed frame that cannot reach your notes or the web. See [Third-party software](third-party.md) for its licence and credit.

**Draw.**
- A diagram opens in a tab of its own, and its changes are saved as you draw: the source after a short pause and the picture when you stop for a moment, when you leave the tab and when you close KastenFlow. The editor has its own undo while the diagram is open; **History** is how you go back afterwards. If the file changed somewhere else while it was open (an agent, another app), what you draw is kept in a copy beside it, `name (conflict …).drawio`, and the tab follows the copy. If it was moved or deleted outside KastenFlow, what you draw goes on as a diagram of its own. A change that cannot be saved (a full disk, a locked file) is tried again until it is, also after you close the diagram.
- **New diagram → From a draw.io template…** starts from the editor's template gallery.
- A link in a diagram opens a web address in your browser, and `[[Page]]` opens that page.
- **Export as SVG** and **Export as PNG** (or **Copy as image**) are in the menu beside the title; **Copy embed for a page** copies `![[name.drawio]]`.
- Pictures that are missing or out of date, such as a diagram an agent made, are drawn again quietly while the editor is installed. Until then a diagram an agent made or changed shows a simple draft picture that KastenFlow draws itself.

**Use it.**
- **In a page.** Type `/diagram` and pick one, or make a new one, or write `![[Login flow.drawio]]` on a line of its own. It shows as the picture, centred; hover for **Edit** (or double-click) to edit it in place, **Open in a tab**, **Copy as image** and export. `[[Login flow.drawio]]` inside a sentence is a link that opens it.
- **On a whiteboard.** Drag a diagram from the Diagrams view onto a whiteboard: a card shows its picture, and a double click edits it over the whiteboard. A `.drawio` file dropped from your desktop is brought in as a diagram; a `.drawio.svg` picture is an ordinary picture.
- **In a slide.** **Insert → Image → Diagram…** chooses a diagram (or makes one) and puts its picture on the slide, as a PNG (drawn by the diagram editor, so it needs to be installed) kept with the deck's pictures so it works in PowerPoint and PDF. Select the picture and choose **Edit diagram** (the toolbar, or the right-click menu) to change the diagram over the slide; the slide's picture is replaced when you close the editor. The slide remembers which diagram the picture is of; a slide never holds the diagram itself.
- **With AI agents.** Agents draw and change diagrams with typed steps rather than XML: `diagram_new` makes one from a description, a Mermaid flowchart (flowcharts only) or a template (three tiers, C4, event driven, CI/CD, network, sequence, ER and more) and lays it out; `diagram_describe` reads it; `diagram_edit` adds boxes and arrows, restyles, groups, moves and lays out; `diagram_lint` and `diagram_preview` check it; `diagram_find_shapes` looks up the editor's icons (AWS, Azure, Kubernetes, flowchart and more; Google Cloud's product icons are pictures in the editor, so that style draws plain boxes in a project and region); `diagram_export` keeps an SVG in `assets/` (it offers no PNG: the diagram editor makes those). Each style (architecture, C4, cloud, Kubernetes, flowchart, sequence, ER, mind map and network) comes with colours, sizes and an automatic layout that works to reduce crossings and keeps boxes on the grid. A step is applied to the diagram as it is when it runs, so what you drew meanwhile is kept, box for box. Agents can still read and write whole XML (`list_diagrams`, `get_diagram`, `create_diagram`, `update_diagram`). A change that takes a lot out of the drawing or moves most of its boxes, and any move to the trash, waits for your review. In a chat with changes held back for you, a diagram change is held back like any other and shows in the review before it is applied.
- **With AI in the app.** The diagram editor's header has **Draw with AI**, which opens the chat about this diagram with "Change this diagram: " ready for you to finish (nothing is sent until you send it); **Check diagram**, which asks the chat at once to look for overlapping boxes, arrows that end nowhere or carry no label, things off the page, too many boxes, crossings, low contrast and unsafe links; and **Tidy**, a menu of the editor's own layouts (flow top to bottom or left to right, tree top to bottom or left to right, radial tree, organic; the tree layouts work only with nothing selected). **Draw with AI** is also in the Diagrams view and in **Insert → Image → Diagram…** on a slide. In the chat, **+ → A diagram…** attaches one, and `/` offers **Draw a diagram**, **Explain this diagram** (read only), **Tidy this diagram** and **Check this diagram**. The review of a held-back diagram change shows its picture before and after (**Show XML** shows the file); once you apply it, an open editor reloads, unless it holds work you have not saved, in which case it keeps your work and tells you once. Until the editor next draws it, a diagram an assistant changed shows KastenFlow's draft picture, in which a library icon is a labelled box.

## Reading PDFs and saved pages

**Moving about.** A PDF opens where you left it, and the place you read stays put when you zoom, resize the pane or hide a list. At the top of the reader are the page (click it to type another), the zoom, the contents, find and the highlights.

| Keys | What they do |
| --- | --- |
| Space, Page Down, Home, End | Read on, to the start, to the end |
| ← → | The page before, the next page |
| Ctrl+F or / | Find; Enter and Shift+Enter go from match to match |
| + − 0 | Larger, smaller, fit the width (also with Ctrl, or Ctrl and the wheel) |
| N, Shift+N, Enter | The next highlight, the one before, open it |
| V | Select without a mouse: the arrows move, with Shift they select more |
| 1 to 5, C | Highlight what is selected in a colour, or with a comment |
| O, H | Show or hide the contents, the highlights |
| Alt+← | Back to where you were before a link, a chapter or a typed page |

- **Contents** has the PDF's chapters, or all its pages small, with a dot where you highlighted. Links inside a PDF work; a web address opens as Settings → Browser says.
- **Paper.** The menu at the right offers white, warm and dark paper. It changes only how the pages are drawn, never the file.
- **A PDF with a password** asks for it. KastenFlow keeps the password only until you close the app.
- **Marks from other PDF apps** are found as a PDF opens, and copied into your highlights if you say so. The PDF itself is never changed.
- **Keep a PDF from the web.** When the browser tab or the extension shows a PDF, **Keep this PDF** puts it in your vault and opens it.

**Highlights.** Select words and pick a colour. A passage may run over lines and pages. Click a highlight to change its colour, write a comment, make a card, copy its text or a link to it, or put it in a page. A comment you type is kept however you leave its box. Highlights work in the same way on a page you kept from the web.

- **The Highlights page** lists them all, from PDFs and from saved pages. Filter them by colour, by kind, by one PDF or page, by project or tag, or by those without a card.
- **Gather on a notes page** in a PDF's menu writes its highlights into an ordinary page, under the paper's own chapters, each with its comment and a link back. Used again, it adds only the new ones and leaves what you wrote alone.
- The same menu renames a PDF (its file, its cards and the links to it follow), shows it in its folder, and moves it to the trash with its highlights. Undo brings both back.
- If a PDF's highlights file cannot be read, for instance after two computers changed it at once, the reader says so, still opens the PDF and writes nothing to that file. **Vault health** in Settings → Privacy and safety names it too.

**Pictures of saved pages** are kept in your vault with the page, up to a limit in number and size. Any other picture from the web shows as a quiet box with its description: **Show once** shows it until you close the page, **Keep in my notes** fetches it into your vault, **Open** shows it in the browser. Nothing is fetched before you click.

## References and papers

The works you cite are the entries of the `.bib` files in your vault. **References** lists them all, and you can cite them from pages, slides and the comparison pages below.

**The References view.**
- Open it from **All views** at the foot of the sidebar or with **Go to References** in the palette. The table shows each work's key, authors, year, title, link, which file it comes from (*managed* or *external*) and where it is cited. Search it, sort by any column, and filter by **All**, **Managed**, **External**, **Incomplete** (fields missing) and **Repeated** (the same key, DOI or arXiv number twice).
- Choose a work to copy its citation, its BibTeX, its link or its `[@key]`; see the pages, decks and pictures that cite it (each with **Open**); open its PDF; change its fields in a form, or its BibTeX text directly (checked as one whole, valid entry with the same key before it is saved); rename its key; or, for an external work, **Make a managed copy**. Every change is one change in the history, and **Undo** takes it back.

**Which files change.** KastenFlow writes only `sources/references.bib`, which it makes when you add your first paper. Every other `.bib` file in the vault is read only: its works are listed as external, can be cited and can be copied, but are never rewritten. **Make a managed copy** copies one work, or all the works of a file, as written (with the `@string` macros they use) into the managed file, which you can then edit. A key that is in two files means the managed file's work. An edit changes only the bytes it means to: a value, a new field on a line of its own, a removed field; comments, macros, fields KastenFlow does not know, spacing and line endings stay as they were.

**Zotero.** Set Zotero's Better BibTeX to auto-export your library to a `.bib` file inside the vault. Zotero keeps that file up to date and its works appear here as external references. KastenFlow never rewrites the file and does not send anything back to Zotero; to change a work, make a managed copy of it first.

**Add a paper.**
- **Add a paper…** (the palette, or the button in References) takes whatever you have: paste BibTeX (several entries are done one at a time), a plain citation (APA, IEEE, Chicago and Harvard styles are read), a DOI, an arXiv number or address, or fill in the form. **Nothing is looked up online.** What you paste is read on your computer, and what could not be read stays empty for you to fill in. A DOI or an arXiv number pasted alone fills only its own field.
- The form shows what was found before anything is saved. Fields that were guessed say **Check this** and empty ones say **Missing**; none is invented. The key is suggested from the author, the year and the title and is yours to change; a key already in use is refused, and a work with the same DOI or arXiv number names the one you already have, with **Open existing** (you can add it anyway). **Save** is one change with **Undo**.
- From the web: with a page open in the browser tab, **Save as paper** in the browser bar (or **Browser: save the page as a paper** in the palette) reads the page's own citation tags and opens the form filled in; a page without them gives only its title and address, and says so. The browser extension's popup has the same **Save as paper** when the page offers tags: it opens the form in KastenFlow and makes no note in the Inbox. After you import a single PDF, a notice offers **Add paper…**: the form is filled from the PDF's own information and a DOI or arXiv number on its first page, and the PDF is linked to the reference, so **Open the PDF** appears in References.

**Cite in a page.**
- Type `@` or `[@` and a few letters, pick **Citation** from the `/` menu, or choose **Insert citation…** in the palette, and choose a paper by key, author, title or year (add `, p. 4` for a page). It writes `[@key]`, or `[@key, p. 4]`, `[see @a; @b]` and `[-@key]` (the year alone) as plain text in the page; the file keeps exactly that.
- The page shows each citation as a chip such as "(Vaswani et al., 2017)", and a card with the title, venue, a link and **Copy citation** when you point at it. A key that is in no `.bib` file shows in a warning colour. The words come back while the cursor is in a citation, so you can edit them. **Ctrl+click** a chip, or press **Ctrl+Enter** inside a citation, to open the reference.
- **Rename a key** in References shows what the change will touch (the `.bib` file, pages, decks, and pictures clipped from papers that name the key) before it makes it as one change, with **Undo**. Only a managed work can be renamed, and not to a key already used. A citation in a deck's master or layouts is reported and left alone.

**Compare papers.**
- **Compare papers…** (the palette, the Highlights page, or two or more papers ticked in References) lists your papers that have a PDF, then PDFs without a reference, then references without a PDF. Tick the papers, choose highlights to start the Evidence column from, name the columns (Question, Method, Evidence, Limitations and Relevance to begin with), and **Create comparison page** makes a table, or **Create outline** makes an outline, as ordinary pages. Every quotation carries its citation and a link back to its PDF page and highlight.
- In the PDF reader, **Insert in page** on a highlight adds the quotation, its `[@key, p. 3]` and the link back to the page open beside the PDF (if none is open, to a new "Notes on" page beside it).
- **Get a first draft from AI** is optional and sends nothing until you press **Ask AI for a draft**: **Show what would be sent** lists the exact passages, each with a checkbox. The answer sets quotations apart from the AI's own words ("Written by AI, to check"), marks a quotation it cannot find in the passages and a `[@key]` that is not among the papers sent, and goes into a page only when you ask, under "Draft by AI: check every claim against the source". It is for you to check that a cited passage supports each claim.

## Templates and starter kits

- **Templates.** Nearly sixty ship with KastenFlow, on shelves for daily
  notes and reviews, knowledge, work, life and writing: a daily planner,
  a weekly plan, meeting notes, book notes, a trip plan and more. Open the
  gallery with **From a template** in Home's **+ New** menu or the palette for a new page,
  or type `/` on an empty page and pick **Template…** to fill that page.
  Each fills in the date, the time, the weekday, the week, the month and
  the year as it starts.
- **Your own.** **Save as template** in a page's ••• menu makes one from
  any page. In the gallery, **Edit template** opens a template's own page
  to change it. The journal's template for new days is chosen in
  Settings → Pages. A project's home menu sets the template for its
  new pages: **Template…** on one of them opens the gallery on it.
- **Starter kits** set up a way of working in one step: a daily planner
  and journal, a second brain (PARA), a Zettelkasten, Getting Things Done,
  a student's courses and assignments, or a researcher's papers and lab
  notebook. Each adds a page that explains it, templates, tag databases
  and whiteboards, never touches your own files, and one Undo takes it all
  back. Pick one when you create a vault, or later from the gallery's
  Starter kits tab or Settings → Pages.

## AI in KastenFlow

AI is optional, and you bring the model.

- **The quickest start.** Open the chat. When no AI is set up yet, it
  looks once whether something on this computer can answer: Ollama or
  LM Studio when one is running, and Claude Code, OpenCode or Codex when
  installed. Each has **Use this**. It looks only when you open the chat,
  and only on this computer.
- **Or add one** in Settings → AI, in three fields: the service
  (Anthropic, OpenAI, OpenRouter, Ollama, LM Studio, vLLM or another
  server), its key, and the model, picked from what the service offers.
  **Get a key** opens the page where the key is made; a program on this
  computer needs none. The name and the address are under **More**, and a
  line says what is sent where. **Test** sends what a real question sends.
  Keys go to your system's keychain, never into the vault, and are sent
  only to the address they were saved for.
- **Or use your ChatGPT plan.** In the desktop app, **Continue with
  ChatGPT** in the same place signs in through your browser: no key, and
  chats, AI writing, brainstorms and suggestions count against your
  ChatGPT plan (you set the limit in ChatGPT → Settings → Usage). Image
  generation and some tools are not available this way. Notes go to
  OpenAI only while that provider is the one chosen. **Sign out** forgets
  the sign-in on this computer. KastenFlow checks the sign-in against
  OpenAI's published keys and ties it to one ChatGPT account, so a sign-in
  made with an earlier version shows **Sign in again** in Settings →
  AI: use it once and you are back. Signing in as a different
  ChatGPT account is refused until you sign out of the first. When the
  sign-in works but needs a look, the ChatGPT row says so in a line of its
  own: the account's identity could not be checked at the last renewal (it
  keeps working, and the check is made again at the next one); the system
  keychain would not keep the sign-in, so it lasts only until KastenFlow
  closes and you sign in again next time; or the keychain could not be
  read just now (the sign-in is not forgotten).
- **If your ChatGPT chats stop working.** A busy server, a dropped
  connection or a timeout never signs you out: KastenFlow tries again
  (see **Poor connections** below) and keeps the sign-in. Open Settings →
  Advanced and read the **Connection report** first: it shows how far
  each recent request got (signing in, renewing the sign-in, loading the
  model list, the request or the answer) and how it ended. Then press
  **Test** on the ChatGPT provider in Settings → AI: it sends a small request the way a
  chat does and names the step that failed. If OpenAI refused the sign-in
  itself, the ChatGPT row offers **Sign in again**; use it. If the
  browser says the sign-in could not be verified, check the computer's
  date and time first. When you ask someone for help, **Copy report**
  and paste it into your message.
- **Pick a model, and what it can do.** The model's name in the message
  box opens a panel with the models your provider or ChatGPT plan offers
  (typing a name still works). **Generation settings** in it shows only the settings that model takes:
  reasoning effort, a thinking budget, temperature, the longest answer.
  A ChatGPT plan offers reasoning effort alone, marked as tried the first
  time you use it: if OpenAI refuses it, the answer says so, is sent
  without it, and the control is left off for that model. The settings
  belong to the chat.
- **When something goes wrong,** the chat says what happened in plain
  words and offers what helps: **Open Settings** for a key that was not
  accepted, **Choose model** for a model that is not there or a credit
  that is used up, a countdown when there were too many requests,
  **Start again** for Ollama or LM Studio when it is not running, and
  **Remove context** or **Start a new chat with this question** when the
  chat is too long. **Retry** is always there on the newest answer, also
  after you changed the key or the model. The technical text is under
  **Details**.
- **Every model can answer.** Some services take only so many tools at
  once, and small models have little room for them. The chat then starts
  with the tools it needs most and looks up the others when a task asks
  for them. A model that cannot use tools at all still answers from what
  you attach, and says so: "This model can answer but cannot change your
  notes."
- **What a chat used.** The model's panel also shows how many tokens the
  chat has taken in and written, as the services reported them. The
  numbers stay on this computer.
- **Poor connections.** A request that meets a busy or rate-limited
  server, a connection that drops, or an answer that breaks off before
  the model has asked for anything is tried again, up to four times in
  all, with a longer pause each time (from half a second to eight). The
  chat says "Connection dropped, trying again (2 of 4)" while it waits,
  and the answer starts again from the top when the connection is back.
  **Stop** ends a wait at once. If a server asks you to wait longer than
  half a minute, the request ends with its message instead. Nothing is
  tried again that a second go cannot change: a refused key, a used-up
  plan or usage limit, a model that is not there, a chat that is too long
  or a certificate that is not trusted. When the last try fails,
  **Details** says how often it tried.
- **Connection report.** Settings → Advanced → **Connection report**
  lists the last requests to your AI providers, newest first: the time,
  provider and model, how far the request got, how it ended (the status
  and a short reason, such as `closed` or `timeout`), how many tries it
  took, whether the sign-in was renewed or the connection made again, and
  how long it took. It holds no keys, tokens, email addresses, prompts or
  answers, so **Copy report** can go straight into a message. **Refresh**
  reads it again and **Clear** empties it. It is kept on this computer,
  not in your vault.
- **While you write.** Select text and choose **Ask AI** in the toolbar or the
  right-click menu: **Make it shorter**, **Make it clearer**, **Fix spelling
  and grammar**, **Turn into a list**, **Translate to…**, **Explain**, **Find
  related notes**, one of the AI actions or of your skills, or a question of
  your own. The answer comes in the chat with **Replace**, **Insert below**
  and **Copy**. Nothing enters the page until you take it, and Ctrl+Z takes it
  back; if the text has changed since you asked, nothing is replaced and you
  are told so. Type `/` in a page for **Ask AI…**, **Continue writing** or
  **Summarize page**, or one of the AI actions; on an empty page, **Ask AI…**
  drafts it. They open the same chat, and **Insert** under the answer puts it
  where the cursor was. (A page in a window of its own has no chat: there the
  answer comes in a panel below the text.)
- **Explain.** Select words and choose **Explain** in the toolbar (or
  right-click the selection: it offers Explain, Ask AI, Copy and Cut). The
  answer comes in the chat, which has the page to read as well; take the
  page's chip away to send the selected words alone. It explains; it never
  writes into the page.
- **The chat** opens from the round AI button at the lower right, or with
  Ctrl+Shift+A, which also puts the cursor in its box; the same key folds it
  again. It opens as a small window over the page, which stays as it is and can
  still be used, and it goes with you from page to page with the conversation,
  the words you have not sent and the answer being written. Drag it to another
  corner, drag its edges to change its size, or use the buttons at its top
  to **Open at the side** or **Open in the Chat view**: it stays the same
  conversation. See [The chat panel](chat.md). A new chat reads only the page
  you are on: its chip follows the page you are looking at while **Follow the page in
  front** (in the **+** menu) is on, **Pin** keeps one, and **+** (or typing
  `@` or `[[`) adds more, such as a whiteboard, a diagram, a date, **Every open
  page**, or a PDF's pages or highlights. Type `/` for what the chat can do and
  for your skills. The chips show exactly what will be sent before you send it,
  and each can be taken away. The message box grows with what you type, up to
  eight lines, and then scrolls. You can ask for an answer again, **Edit and
  resend** a question, and search your chats by name or by what was said in
  them. It can create and design pages, add cards and fill whiteboards,
  rewrite a section and propose templates. **Ask AI about this page** in a
  page's ••• menu starts a chat about it. Brainstorm on a whiteboard, and every
  idea arrives as a card.
- **Attach text, pictures and files.** Paste into the message box, drop
  onto it, or choose **+ → Attach a file…**. A long paste (over
  about 2,000 characters or 40 lines) becomes a "Pasted text" chip
  instead of filling the box; open the chip to read it, and **Insert as
  text instead** puts it back. You can also attach a picture (PNG, JPEG,
  GIF or WebP), a text or code file (UTF-8, up to 1 MB: Markdown, plain
  text, CSV, JSON, source files and the like) or a PDF; a PDF dropped on
  the message box is attached, not imported into your vault. At most five
  go with one message. A picture is scaled down to at most 2048 pixels on
  its longest side and 5 MB before it is kept (a scaled GIF keeps only
  its first frame, and a picture saved again may change from PNG to
  JPEG; the chip says what was done). A PDF is read as text, its first
  10 pages and at most 30,000 characters; one with no text, such as a
  scan, is refused with advice to attach its pages as pictures. Text is
  cut at 200,000 characters, and the chip says so. Anything else is
  refused in a sentence that names the file. Each attachment is a chip
  you can open to look at, and one that could not be used stays as a chip
  that says why until you dismiss it. Text goes to the model fenced and
  marked as material to read, not as instructions to follow. A sent
  question shows its attachments, and the chat keeps them with it (on this
  computer, not in your vault) so it can look at them again.
- **Pictures and the model.** A model that cannot read pictures says so
  on the chip ("This model can't read pictures") and is never sent one,
  instead of ignoring the picture. When KastenFlow does not know, as with
  a model on a local server, the chip says the model "may not read
  pictures", and **Send pictures to this model anyway** tries it for that
  chat. On a ChatGPT plan KastenFlow cannot be sure either: a picture is
  tried the first time you send one, and if OpenAI refuses it the answer
  says so.
- **Long jobs, limits and Continue.** The chat no longer stops after a
  handful of tool calls. It works in steps (each one a trip to the model;
  "Step 7" is said quietly under the answer), reads several notes at once
  when it can, and in a job with many parts is asked to keep a short
  **plan** above the answer, a checklist that goes from to do to doing to
  done as it works. One answer may take up to 80 steps, 250 tool calls
  and 30 minutes; Settings → AI → **Limits of one answer** changes each
  (**Steps in one go**, **Tool calls in one go**, **Minutes in one go**)
  and puts the usual numbers back. When it reaches a limit it
  **pauses**: a calm line says why ("Paused after 80 steps — Continue to
  let it go on") with a **Continue** button, and pressing it carries on
  in the same answer with a fresh allowance. A pause is not an error and
  nothing is lost. The chat pauses in the same way if it notices it is
  going round in circles (the same call with the same result, again and
  again), if an answer or a tool call keeps being cut off by the model's
  length limit, or if KastenFlow was closed while it worked.
- **Talking to it while it works.** Send another message while the chat
  is working and it waits instead of being refused: it shows as waiting
  ("Will be sent at the next step"), and the chat takes it up at its next
  step, so a correction reaches it in the middle of the job. **Stop**
  stops the work and drops what was waiting; a message that was waiting
  when the chat paused is still waiting when you press **Continue**.
- **Long conversations.** The whole conversation goes back to the model
  with every request, so a chat that has done a lot can outgrow what the
  model can read. As it nears that, KastenFlow first leaves out the
  contents of old tool results and older pictures (the newest two stay),
  which the chat can ask for again, and, nearer still, replaces older
  steps with a short summary that keeps the plan and the list of changes
  waiting for your review. It tells you: "Earlier steps were summarised to
  make room." For a model that Ollama, LM Studio or vLLM runs,
  KastenFlow asks the program how much the model reads, and tells Ollama
  how much to make room for (up to 32,768 tokens unless you say
  otherwise). You can set the size yourself with **Reads at once** in the
  model's **Generation settings**. For any other server it assumes 100,000 tokens.
- **Chats keep working in the background.** A chat that is working goes
  on when you close the chat, switch to another view or to a deck in
  Slides, or close the window to the tray (the usual **Keep running when
  the window closes**, in Settings → Quick note and notifications). The chat button at the top
  right shows a pulsing dot while a chat works and, when you are not
  looking at them, a count of the chats that finished, paused or failed;
  opening a chat clears it. In the chat list each chat says Working,
  Paused, Interrupted or Failed (and Done while it is news). When
  KastenFlow is in the background and notifications are on, a system
  notice says that a chat has an answer, has paused or could not finish,
  in fixed words that never show what the chat said. In Slides, the
  assistant tab brings back its deck's conversation, plan and answer when
  you return to the deck, and its header says whether it is working.
  Quitting KastenFlow from the tray stops a working chat.
- **Chats are saved on this computer, not in your vault.** After every
  step KastenFlow saves the chat in its own data folder for this vault:
  what was said, the plan, the attachments and the changes waiting for
  your review. They come back after a restart and appear in the chat
  list. The folder also holds what the chat read from your notes to
  answer, so treat it like your other app data; no keys or tokens are
  saved in it. A chat that was working when KastenFlow closed or crashed
  is listed as **Interrupted**: open it and press **Continue**. It goes
  on from its last step and nothing that already ran runs again; what it
  did before is in History. KastenFlow never deletes a chat on its own,
  however old or many: **Delete** in the ••• menu beside it moves it to
  **Archived**, from where it can be brought back. Only there does **Delete
  this chat…**, or **Delete archived chats…** for all of them, take the saved
  copy off this computer for good (a chat with changes waiting is left
  alone). What a chat changed in your notes stays in History, and **Save as a
  note** in the same menu makes a note of the
  conversation in your vault if you want to keep its words there. The
  attachments of all the chats in a vault share 200 MB on this computer:
  when that is used up a new attachment is refused with a sentence, and
  deleting old chats frees the attachments only they used.
- **Changes wait for your review.** When a chat changes your notes, the
  changes are not written yet. A bar above the message box says how many
  are waiting, with **Review**, **Apply** and **Discard**. **Review** shows
  each file's change: a note as a text diff, a deck slide by slide, a
  diagram as its picture before and after. **Apply** writes them all
  together as one change, which **Undo this chat's changes** takes back.
  **Discard** (it asks first) throws them away; only the chat's waiting
  copy is removed, never anything in your vault. If a file changed since the
  chat staged its changes, KastenFlow combines what it can: a note is
  merged with your edit, and a deck or diagram edit is repeated on the file
  as it is now. When something cannot be combined, such as a whiteboard that
  changed, nothing is written and the bar says so: **Recalculate** repeats
  the chat's steps on the files as they are now and lists any step it had
  to leave out. A rename, a move, the trash, a rewrite of a whole note, a
  tag schema or a template is never run in a preview: it goes to Review as
  a proposal for you to accept or reject. Choose **Apply directly** under
  *Changes to your notes* in the model's panel to have its changes saved as it makes them. Changes you
  have not applied are kept with the chat, so they are still waiting
  after you close and open KastenFlow (they live in the vault's cache
  folder, never in your notes), and the search and the chips see your
  notes as they are, not the waiting changes. Agents connected over MCP
  are not affected.
- **Look only.** The same list has **Look only**: the chat reads your notes and has no tool that changes anything, a
  coding agent such as Claude Code included. Changes that were waiting
  stay for you to apply or discard.
- **Check an answer.** When an answer links to a page that is not in your
  notes, or to one that was not opened for it, a quiet line under the
  answer says so and names the page. This is worked out on your computer,
  without asking the AI again.
- **AI actions.** Type `/` in the chat's box for a list of actions:
  **Explain**, **Compare sources**, **Outline**, **Extract action items**
  and **Draft project update**, and for diagrams **Draw a diagram**,
  **Explain this diagram**, **Tidy this diagram** and **Check this
  diagram**. An action is a short Markdown file: its header says what it
  needs (the selection, the page, sources, the project), whether its answer
  is only read, inserted or proposed for review, and where it is offered
  (the editor, the chat or the PDF reader); the rest is the instruction.
  They ship with KastenFlow.
- **Keep a question as an action.** When a question worked well, point at it
  in the chat and press **Save as action**. Give it a name, select any words
  that change each time and choose **Make a field**. The action is then behind
  `/` in the chat and in a page, and under **Ask AI** for selected text; one
  with fields asks for them first. The notice has **Undo**.
- **Your own actions as files.** To change an action, or add your own, put a file in
  the vault's `templates/ai/` folder; one named like a built-in, such as
  `Compare sources.md`, replaces it. They are not page templates: they stay
  out of the template gallery, search, backlinks and the graph, and agents
  can only propose changes to them.
- **PDF pages as context.** In the PDF reader, **Ask AI about these
  pages…** sends the pages you choose (up to 10 pages and 30,000
  characters) and **Explain** on a highlight explains it; a chip can also
  send a PDF's highlights (up to 50 and 20,000 characters). The text is
  fenced and marked as the PDF's own words, not as instructions to follow.
- **Everything the AI writes** is marked on the page, listed in History
  and undone in one step. Pages you lock with **Lock for agents** are
  read-only to it.

## Quick note and the tray

- **Quick note from any app** opens a small box over whatever you are doing:
  Ctrl+Shift+Space (⌘⇧Space on a Mac), from any app. Type and press
  Enter to put it in the Inbox. Tab switches the target to Today's
  journal, a recent place or a project; Ctrl+K (or a click on the target)
  opens a picker where a few letters reach any page, and Enter adds the
  note to it. Ctrl+Enter keeps it and opens it in KastenFlow. Days, `#tags`,
  `[]` and `>project` are read as everywhere, and pasted pictures are kept. A web address alone is clipped to the Inbox, or added to a
  page or the journal as a link. A page that is saved already is not saved twice: the notice offers **Open** and
  **Save another snapshot**. When the page will not come, its link is kept and the notice says why. Esc closes it and keeps what you typed
  for next time. Change the shortcut in Settings → Quick note and notifications.
- On Linux with Wayland, apps can't claim a global shortcut. Bind
  `kasten-app --capture` in your desktop's keyboard settings instead;
  Settings → Quick note and notifications shows the exact command.
- **Closing the window keeps KastenFlow running** in the tray (or the Dock on
  a Mac), so quick notes, backups and any chat that is working carry on. The tray menu opens KastenFlow,
  starts a quick note, backs up now, gets the latest or quits. Quitting saves
  what is open first, and asks when something [cannot be saved](#when-something-cannot-be-saved). Turn
  off **Keep running when the window closes** in Settings → Quick note and notifications to
  quit when the window closes.
- **Notifications** say when a backup keeps failing, an update is
  ready, or a chat has an answer, has paused or could not finish, only
  while KastenFlow is in the background, and never show what a note or a
  chat says. They can be turned off in Settings → Quick note and notifications.
- **Reminders** tell you when a to-do with an hour is due, such as
  `- [ ] Call Anna @2026-12-28 14:00`. They are off until you ask for them:
  KastenFlow asks once, when your vault has such a to-do, and **Remind me of
  to-dos with an hour** in Settings → Quick note and notifications turns them on
  or off. Choose there to hear at the time, or 5, 10 or 30 minutes before.
  - KastenFlow has to be running; closed to the tray is enough. What came due
    while the computer slept or KastenFlow was closed is said once.
  - The notice only says that a to-do is due. Turn on **Show the to-do's name**
    to see which one.
  - In the window the to-do stands at the bottom right with **Done**, **In an
    hour**, **Tomorrow** and **Another day**. Each changes the to-do's own line,
    and Undo takes it back. After a notice, open KastenFlow to find it there.
  - KastenFlow has no quiet hours of its own: your system's Do Not Disturb or
    Focus decides when notices show. With **Notifications** off there are no
    reminders at all.

## The browser tab

Settings → Browser turns on a browser that opens in a tab of its own, beside
a page or on its own (it is off until you turn it on). Its cookies and history
are kept apart from KastenFlow's, no page in it can reach your notes, and it only
opens web pages. Type an address or something to search for (Ctrl+L), and drag
the tab to the side, or open a link from a page there (Settings → Browser, **Open
web links in**; Shift+click uses the other way). An address the browser does not
open stays in the box, with the reason under it, to be corrected.

- **Capture page** and **Capture selection** read what you are looking at and
  show what would be kept: a title you can change, the start of the text and
  where it goes. Nothing is written until you press **Save**. A capture is a note
  tagged `capture`, with the address, the site and the day, in the Inbox or a
  project; sent to a page, it is added as a quote with a link to its source, and
  nothing in the page is changed. The first capture makes a `capture` tag
  database with views by site and by day. A page you have already kept is
  said so ("Already saved on 2026-09-01 · Open · Save another snapshot"); a
  snapshot is a second card that points back at the first, which is not touched.
  The notice after **Save** has **Open** and **Undo**: a new card goes to the
  trash, a quote is taken out of the page again.
- **Favourite sites.** The star beside the address keeps the page on the start
  page of a new browser tab; pressing it again takes it off. Settings → Browser
  has the list, where you can also add a site by its address.
- **New tabs and keys.** The **+** beside the address box opens a new browser
  tab with the cursor in the address box, and a link that wants a window of
  its own opens in a tab beside the page. **Ctrl+T** does the same as **+** when a
  browser tab is the one in front (anywhere else it opens Home, as before).
  **Ctrl+T**, **Ctrl+W** (close the tab) and **Ctrl+L** (the address box) keep
  working while a web page has the keyboard, so you need not click out of the
  page first; they are taken only while KastenFlow's window is in front. A tab
  you have not looked at for ten minutes is closed to save memory and loads
  again, at the same address, when you come back to it.
- **For slides.** A web page in a slide, or a link followed in a presentation,
  is shown by this browser too (see [Slides](#slides)), so **Use the browser**
  must be on. The browser keeps up to four pages open at once; opening more
  closes the one you used least recently, never the page beside a slide.
- Some sites, Google among them, may refuse to sign you in inside an embedded
  browser. The arrow beside the address opens the page in your system browser.
- **What a page may use.** On macOS and Linux a page gets no camera, microphone,
  location or notifications, and your clipboard only when you paste. On Windows
  the system asks you before a page gets any of these, and names the site.
- Menus and dialogs that open over a page hide it for a moment, as a web page
  is drawn above everything else in the window. **Clear browsing data** is in
  Settings → Browser. On a Mac it needs macOS 14 or later: before that the
  browser's data is kept together with KastenFlow's own settings.

## Captures and the browser extension

Everything kept from the web is a note tagged `capture`, and the **Captures** table
lists them: the address, the site, the day, a status (New, Read, Filed) and whether you
have read it (Unread, Reading, Finished). The same page written another way (`http` or
`https`, with or without `www.`, a `#fragment` or `utm_` tracking) is the same page. Open it
from the palette, or with `#capture` in the **Tag Database**. Its views are
All, By site, This week, and **This project**. File a capture in a project with
**Move to…**, or from the project overview's Captures tab. In a project's page, type
`/database` and pick **#capture in this project** to show that project's captures
in the page.

The **browser extension** for Chrome and Edge sends the page you are on, a selection,
a link, a picture, an area of the page or a PDF to KastenFlow. It is off until you turn it on in Settings →
Browser. What you send while KastenFlow is closed waits in the browser.

- **Put it in the browser.** KastenFlow carries the extension and keeps its files up to
  date: Settings → Browser → **Show extension folder** opens them. Open `chrome://extensions` (or `edge://extensions`),
  turn on Developer mode, choose **Load unpacked** and pick that folder. There is no
  store listing yet.
- **Pair it once.** Settings → Browser → **Pair** shows a code of eight
  letters and digits. Open the extension, type the code and press **Pair**. It works
  once, for two minutes and five tries. You can revoke a paired extension in the same
  place, and it never works again.
- **Send.** Press the extension's button, or right-click a page, a selection, a link
  or a picture and choose **Send to KastenFlow**. The popup lets you pick where it goes
  (Captures, a project or a page; **Another page…** finds any page by words of its title), and add tags and a **Note**: why you keep it, or a
  to-do. Your note is written above the page's text, and "read again tomorrow #work" in
  it becomes a to-do with a day and gives the tag. A page sent to a page becomes a quote
  with a link to its source; nothing in the page is changed. A page you already sent is
  not sent again by accident: the popup says it was saved and offers **Save another
  snapshot**, and a right-click send says so and sends nothing. (A selection you sent
  that way waits in the popup until you choose.) A capture for a project or a page that
  is gone goes to your Inbox, and says so.
- **What it can do.** It can add captures and nothing else: it cannot read a note,
  change one or delete one. KastenFlow listens on `127.0.0.1` (this computer only), by
  default on port 7434, only while it runs and only with the switch on. Each capture is
  one change in the history, and **Undo** takes it back.
- **If it cannot reach KastenFlow**, the popup says so: KastenFlow is closed, the switch is
  off, or the port is different (the popup has an Advanced field for it). You can go on
  sending: what you send waits in this browser, up to 20 captures (4 MB together), and
  goes with your next one, when you open the popup, or when the browser starts. The
  button shows how many wait, and the popup lists them, each with **Remove**. When there
  is no room for another, it says so instead of losing it.

## Connect AI agents

KastenFlow serves its vault over [MCP](https://modelcontextprotocol.io). Agents read, search and write through the same core and guardrails as the app:

- locked notes and oversized writes are refused (lock a page from its menu with **Lock for agents**);
- templates, big removals (a diagram that loses a lot of its drawing, a deck that loses slides) and bursts of changes wait for your review, and so does anything sent to the trash that is a whiteboard, a deck or a diagram; a whole project waits in every mode, and the review says all that would go with it;
- every agent session can be undone;
- how much agents may do without asking is yours to set, for the whole vault or per project: Review everything, Balanced or Autonomous. See [Agent modes](agents.md), and [MCP tools](mcp-tools.md) for what agents can do.

Turn on history for the vault first, in Settings or with `kastenflow start-history --vault ~/Notes`. The command-line tool is `kastenflow`; the older name `kasten` still works as an alias.

**Connect an app.** The quickest way is **Settings → AI agents → Connect an app**. It lists Claude Code (also the Code tab in Claude Desktop), Claude Desktop, Cursor, VS Code and Codex, each with how it stands: not on this computer, ready, connected to this vault, or set up for another vault. Press **Connect** and it is done. Claude Code is set up with its own `claude mcp add`, using the app path saved in Settings. For the others, KastenFlow shows the settings file first, keeps a copy beside it the first time (`<name>.before-kastenflow`), and adds or updates only the `kasten` entry; everything else in the file stays as it is, to the last space. Codex's comments are kept. **Disconnect** takes the entry out again. A file with comments in JSON, or a layout KastenFlow cannot edit safely, is refused and left as it was; use the lines below instead. If a connect fails, the row shows the error and **Try again**.

The installed app is the MCP server: `kasten-app --mcp`. **Settings → AI agents** copies each line below with the app's full path on your computer, which is `/usr/bin/kasten-app` on Linux and `/Applications/KastenFlow.app/Contents/MacOS/kasten-app` on macOS.

```sh
# Claude Code, over stdio, in every folder you use it from
claude mcp add --scope user kasten -- kasten-app --mcp --vault ~/Notes

# Clients that connect by URL: http://127.0.0.1:7433/mcp, with a bearer token
kasten-app --mcp --vault ~/Notes --http
# token: ~/Notes/.kasten/cache/mcp-token (Settings → AI agents → Copy the token)
```

For Claude Desktop, Cursor and other apps with an `mcpServers` setting, Settings copies a ready-made entry. A build from source can run `kasten-mcp` with the same arguments in place of `kasten-app --mcp`.

The command-line `kasten-mcp` prints these lines for itself, with its own path and your vault's full path, and checks itself (the installed app has no console on Windows, so Settings is where it shows the same lines):

```sh
kasten-mcp --vault ~/Notes --setup claude-code   # or claude-desktop, cursor, codex, or http
kasten-mcp --vault ~/Notes --setup cursor --write    # puts the entry in the app's own settings file
kasten-mcp --vault ~/Notes --setup cursor --remove   # takes it out again
kasten-mcp --vault ~/Notes --check               # says how it is doing; exits 1 when something is wrong
```

`--setup codex` prints a block for Codex's settings file, `~/.codex/config.toml` (`.codex\config.toml` in your user folder on Windows): a stdio server that runs `kasten-mcp` with its full path and your vault in `KASTEN_VAULT`. Without `--write` it only prints. `--write` and `--remove` work for Claude Desktop, Cursor and Codex and change nothing else in their files; for Claude Code you get its own `claude mcp` line to run.

**An agent in a terminal** needs no connection: it uses the same tools through the `kastenflow` command, under the same rules. See [MCP tools](mcp-tools.md#from-a-terminal).

### Claude Code and Codex in KastenFlow

Claude Code and Codex can also run inside KastenFlow, in a terminal on your vault. The first time, KastenFlow shows what an agent can do and which files it adds, and starts nothing until you say so. A bar over the terminal counts what the agent changed: **Show changes** lists it, with **Restore** and **Keep** for each change made past KastenFlow's tools, and **Undo all** takes the session back. See [Claude Code and Codex in KastenFlow](agents.md#claude-code-and-codex-in-kastenflow) for the details, and for what KastenFlow cannot protect.

### Working with an outside AI

An AI in Claude Desktop, Claude Code or Codex works in your vault only through KastenFlow's tools, under the agent mode you chose, and one visit is one session that **Undo** takes back. It can write a whole LaTeX paper (files, figures, citations from your References), make a diagram into a figure, put a picture on a slide, and, when you have switched smart pages on, make those too. It runs no program: a chart is a PNG it makes itself and sends. A few things need the KastenFlow app open: building a paper and keeping its PDF, drawing a diagram as a picture, and reading what you have selected. With the app closed the AI is told so in a sentence and nothing is changed. The selection is shared only after a client asks, for two minutes at a time, with "Shared with a connected client" shown in the chat panel, and never leaves your computer except to that client. [MCP tools](mcp-tools.md#working-with-an-outside-ai) has the details and a worked visit.

### Skills

A skill is a page that tells your AI how you want something done. Open **Skills** from **All views**, or type **Go to Skills** in the palette. The list has three groups:

- **How to do things**: meeting notes, a weekly review, a talk from a page.
- **How it should look and sound**: your writing, your slides.
- **What to remember about me**: who you are and who you write for.

The switch on a row turns a skill on or off. Your AI never gets one that is off. **Space** opens a skill beside the list, **Enter** opens its page.

**Add one.** **Ready ones** are there to read and add with a click. **New skill** has three ways: write it (a name, when to use it, what to do), pick a page you have, or pick two or three pages or decks you like and let the AI write their style down, which you read and change before it is saved. You can also choose **Use as an AI skill** in any page's menu; **Stop using as a skill** takes it back, and the page stays.

**Use one.** Name it in the chat, or choose **Try it** on a skill. Your AI also looks for the ones that fit before it writes pages, slides or whiteboards, and **Ask AI**, **Continue writing** and the AI actions that write in a page follow the ones for pages.

**In Claude Code and Codex.** Once they are connected to KastenFlow (see [Connect AI agents](#connect-ai-agents)) they see the same skills. In Claude Code each one is a command: type `/mcp__kasten__` and its name, such as `/mcp__kasten__meeting-notes`. In Codex, name the skill in your message and it reads it through the `skills` tool. For a tool that is not connected, choose **Save as a file** on a skill: you get a `SKILL.md`. Claude Code finds it in `~/.claude/skills/<name>/SKILL.md`.

**Safe by default.** Skills are ordinary pages tagged `#skill`, so they have a history, and you can edit, link and move them like any other. What an AI adds or changes in one waits in **Review** in every agent mode, Autonomous too. A skill that comes with an import or a page saved from the web arrives switched off: read it, then switch it on. See [MCP tools](mcp-tools.md#skills-styles-and-memory).

### Routines and what agents did today

A routine is an agent run you set up to repeat, such as a daily check of the conference notes. Claude Code and Codex connect to `kasten-mcp` over stdio, so a routine works with KastenFlow closed. Each run is one session named as the agent names itself (for example `routine: conference tracking`), and two runs show as two sessions with the same name and different start times. A routine updates its notes with one `batch`, so a run is one change you can take back with one undo, and it can stamp a `last_checked` property on the notes it looked at.

**Home → Agents today** lists, for each agent session today, the agent's name, how many changes it made, the notes it touched, the proposals still waiting for you, and **Undo**. In **History**, **Today by agents** shows the same changes. Your own edits are never in either. Agents can ask the same with the `activity_digest` tool.

An agent can ask the same with the `server_status` tool. It says whether the vault keeps history and whether this program can draw slides for the agent (`render_slide`, `render_grid`, and the exact text sizes `lint_deck` uses). The open KastenFlow app draws them in its own window, so keep it open while an agent works on slides. The `kasten-mcp` program from the command-line download also draws them in Chrome, Chromium or Edge when one is installed; it never installs one, and never runs it without its sandbox. Where nothing can draw, agents use `lint_deck` to check slides instead.

[skills/kasten/SKILL.md](../skills/kasten/SKILL.md) teaches Claude Code the vault's conventions. Review and undo agent work from the app, or from the command line:

```sh
kastenflow proposals --diff    # changes waiting for review
kastenflow accept ID           # or: kastenflow reject ID
kastenflow undo-session ID     # revert a session as new commits
```

## Backup and restore

Your notes are files on your computer. Sync keeps a copy in a private
repository of yours and keeps your computers and your phone the same; the
[sync guide](backup.md) has the whole of it. Everything below is in Settings →
Backup and sync (restoring a point in time is in History), and the menu of the
vault's name at the foot of the sidebar (or the status bar, when it is on) says
how it stands ("Up to date", "3 changes waiting").

- **GitHub.** **Sign in with GitHub**: GitHub shows a code to confirm,
  and KastenFlow creates a private repository and pushes your vault to it.
  After that it syncs about 30 seconds after you pause and every few minutes,
  never with force. Sign out removes the token from this computer.
- **Any other git host.** Give a private repository's address (`https://`
  or SSH) with a token for it, or use SSH keys or git's credential helper.
  The token is checked before it is saved, kept in your system's
  keychain and sent only to that host.
- **Backup files.** Choose a folder, such as one Dropbox, Google Drive or
  OneDrive keeps in sync, or a disk. Once a day, after KastenFlow has been
  idle for a moment, it writes the whole vault and its history to one
  file there, checks it, and keeps the newest seven. Backup files aren't
  encrypted, so choose a folder only you can read.
- **Restore.** On a new computer, choose **Restore from a backup** where
  you open a vault: sign in with GitHub and pick the repository, give a
  git address, or pick a backup file. The folder you restore into must be
  empty. The vault comes back with every page and its whole history.
- **Get latest.** What another computer sent comes in by itself, or from a
  backup file when you choose one. It never overwrites: if both computers
  changed the same lines, the other version is kept beside yours until you
  choose, side by side, what to keep.
- **Restore a point in time.** History's **Restore everything to this
  point** puts the whole vault back as it was. Files made since then go
  to the trash, and Undo reverses it.
- **Empty trash** (Trash view) removes trashed files for good from the
  folder, only when you ask, never through AI or agents. What was in them
  stays in the vault's history, and Undo brings them back. A file history
  does not hold, such as one your `.gitignore` names, stays in the trash,
  listed under its page or project.

Pushes go only to a remote you set or confirmed on this computer, so a
vault someone shares cannot send your notes elsewhere; a vault that names
one waits until you choose **Back up there** in Settings → Backup and sync. Protect the remote's main branch against
force pushes and deletion: it is the one copy no local process can
destroy.

## The command line

`kastenflow` does much of this without the window; `kasten` is its older name. It
works on the vault in the folder you are in, or on another with `--vault ~/Notes`.
With `--json` it answers for other programs, and `kastenflow help` lists every
option.

| Command | What it does |
| --- | --- |
| `init [FOLDER]` | Makes a new vault, or finishes one; `--name` names it |
| `capture TEXT` | Keeps a thought in the inbox. A day, `#tags`, `>project` and `[]` for a to-do are read from the words; `--plain` keeps it as typed |
| `search WORDS` | Searches the text of every note; `--limit 20` sets how many |
| `verify` | Checks that the vault is whole, and with `--remote` the backup too |
| `history [NOTE]` | Shows the versions of the vault, or of one note |
| `restore NOTE VERSION` | Brings a note back as it was; `--vault-wide VERSION` does it for everything |
| `import FOLDER` | Brings notes in from another app or folder; `--dry-run` only looks |
| `undo VERSION` | Takes one change back, such as an import |
| `reindex` | Builds the search index again from the files |
| `start-history` | Starts keeping history in a vault that has none |
| `sessions` | Lists what agents did, session by session |
| `undo-session ID` | Takes back everything one agent session changed |
| `proposals` | Lists agents' changes that wait for you; `--diff` shows the lines |
| `accept ID` | Accepts a waiting change |
| `reject ID` | Declines a waiting change |
| `trust ID` | Lifts the soft limits of an agent's session for an hour, or for `--minutes` |
| `tools [WORDS]` | For agents: lists their tools, or those for a task |
| `tool NAME` | For agents: runs one tool, under the agent's rules |
| `backup-file FOLDER` | Writes the whole vault into one backup file |
| `clone-backup SOURCE FOLDER` | Restores a vault from a backup file or a git address |
| `get-latest` | Brings in what another computer backed up |
| `backup-now` | Backs up now and says what happened |
| `backup-status` | Says what waits, when the last backup was and which files are left out |

## Updates

- Turn on **Check for new versions** in Settings → About; the app also
  offers it once, after it first opens a vault. It then asks GitHub for
  the latest release once a day, and sends nothing else.
- A new version shows under Settings → About and in the status bar, with **What's new** listing
  the changes. **Install and restart** downloads it, checks its signature,
  saves everything that is open and restarts into the new version. If
  something cannot be saved, it stops and names it, and nothing is installed. With
  **Download new versions automatically** on, the download happens by
  itself, and **Restart to update** shows above the page or in the status bar.
- Where an update can't install itself, **Download** fetches the
  installer for your computer, and the release page has every package.
- Installing replaces only the app: your vault stays where it is.
  **Skip this version** hides that release until a newer one is out.
