# KastenFlow user guide

KastenFlow is a desktop app for notes, projects and talks. Everything it keeps is a plain
file in one folder you choose, the *vault*, and every change is kept in the vault's
history. This page gets you going. Each part ends with the guide that knows more.

New since the last version? See [What is new](whats-new.md).
- [What each export keeps](exports.md): PDF, Word, web page, Markdown and PowerPoint, kind by kind

## The first five minutes

The first time, KastenFlow asks one thing: where your notes should be.

- **Make a new folder for my notes** makes a vault, with a starter kit if you like.
- **Open one I have** takes a KastenFlow vault, an Obsidian or Logseq folder, or any
  folder of Markdown notes. It says what the folder holds before it opens it.
- **Look around first** opens an example. Nothing you do there is kept. **Make my own**,
  in the line at the top, goes back to the choice.

A new vault has **Start here** on Home: write a page, link two, catch a quick note, start a
project, make a slide, ask the assistant. Each step ticks itself when you have done it,
and **Show me** points at the place.

![Home. On the left the sidebar with the views, projects and pages; in the middle a line to write in and what to go on with; on the right what needs an answer, the projects and an old note that came back](screenshots/home.webp)

Four keys are enough to begin:
- **Export a project…** (the palette, a project card's menu, a project's row in the sidebar, or Settings → Vault) opens the export window. There a project becomes one PDF, one Word file, a folder of web pages or a folder of Markdown files, with a preview and working links ([What each export keeps](exports.md)). Its choice **Folder** makes a copy to bring into another vault, and shows what will be written before it writes anything: the project's pages, whiteboards and decks, the pictures and PDFs they use with their highlights, the tag schemas their notes use, and the works they cite as a `references.bib`. Files that were brought into the project but that none of its pages links to are listed with a tick: they go along unless you take it away, and then the folder says how many were left out. The history, `.kasten/`, the trash, chats and settings are never included. It writes into a new or empty folder outside the vault, with a manifest that records every file's size and checksum, so a damaged or edited bundle is refused on the way in.

| Keys | What they do |
| --- | --- |
| `Ctrl+K` | Find a page, or anything the app can do |
| `Ctrl+N` | Write down a thought, wherever you are |
| `Ctrl+Shift+N` | Start a page |
| `Ctrl+Z` | Take back the last thing you did |

`?` shows all the others, and so does [All keys](keys.md). On a Mac, Ctrl is ⌘.

## Write a page

Press `Ctrl+Shift+N`, give the page a title and write. There is nothing to save.

- Type `/` on an empty line for everything a page can hold: headings, to-dos, tables,
  pictures, formulas, columns, whiteboards.
- Type `[[` to link another page. If there is none with that name yet, the link makes it.
- Type `@friday` to link a day.
- **Add property** under the title gives the page a status, a date or anything else.

A page can hold other pages: **New sub-page** is at its foot.

More: [Pages](pages.md), [Keys while you write](writing-keys.md), [Widgets](widgets.md).

## Catch a thought

Press `Ctrl+N`, write, press Enter, and you are back where you were. The note waits in the
**Inbox** until you have time for it.

Write as you would say it. "Call Ana tomorrow 14:00 #work" becomes a to-do for tomorrow at
two with the tag *work*. The chips under the field show what was understood before you press
Enter.

Now and then open the Inbox and go through it from top to bottom. One key for each note
makes it a task, a page or a card on a whiteboard, or lets it go.

More: [Your day](day.md) for the Inbox, the journal, tasks and the calendar, and
[Keep things from the web](captures.md).

## Plan a project

Press **+** beside **Projects** in the sidebar. A project is a page with a home of its own:
its pages, whiteboards and to-dos in one place, with a board and a timeline of its tasks as
tabs.

More: [Projects](projects.md).

## Give a talk

Open **Slides** and press **New deck** to begin with a design. If you would rather think in
words, choose **Write a talk**: you write a page, and the slides stand beside it and draw
themselves. A heading starts a slide, short lines go on it, and longer sentences become
your notes.

More: [Slides](slides.md), [Presenting](presenting.md) and [Animations](animations.md) that
move and can be touched.

## Think on a whiteboard

A whiteboard holds notes as cards, stickies, pictures and arrows. A card is the note itself,
so a change on the whiteboard is a change in the note.

More: [Whiteboards and diagrams](whiteboards.md).

## Find things again

`Ctrl+K` finds a page by its title, also with a letter wrong. `Ctrl+Shift+F` searches
everything you wrote and shows the sentences. **All notes** lists every page and card, to
filter by project, tag and date.

Give pages a tag, and the tag becomes a table, a board or a calendar of them.

More: [Find things again](search.md), [Tables and databases](databases.md).

## Read and cite

Drop a PDF into the app, read it there and mark what matters. Each highlight becomes a card
that leads back to its place. Papers from your `.bib` file can be cited in pages and slides.

More: [Papers and references](papers.md), [LaTeX](latex.md).

## Ask the AI, if you want one

KastenFlow works without AI, and nothing is sent anywhere until you choose one. When you
have, the button at the lower right opens a chat about the page in front of you. Claude Code,
Codex and other agents can work in your notes too. You say how much they may do alone, and
you can take back what they did.

More: [The chat](chat.md), [Agents](agents.md), [Automations](automations.md).

## Back up to GitHub

A backup keeps your notes safe when the computer is not, and keeps your other computers and
your phone the same. Open **Settings → Backup and sync**, choose **Set up GitHub sync**,
sign in and let KastenFlow make a private repository. From then on it runs by itself.

On another computer, choose **Restore from a backup** where you open a vault.

No GitHub? Any other git host works, or a folder that a cloud drive keeps in step.

More: [GitHub sync and backup](backup.md), [Your notes on your phone](on-your-phone.md),
[Publish a page](publishing.md).

## Take something back

- `Ctrl+Z` takes back the last thing, also a move or a change to many pages.
- What you delete goes to the **Trash**, where it can be put back.
- **History** has every version of every page. **Restore everything to this point** puts
  the whole vault back as it was.

## Your files

- Pages, cards and journal days are Markdown, tag databases are YAML, whiteboards are JSON
  Canvas and a deck is one text file. The [vault format](vault-format.md) describes each.
- You may open the folder in any editor. KastenFlow notices changes made outside, and keeps
  both versions if a note changed in two places at once.
- Keep the vault out of folders that OneDrive, Dropbox, iCloud Drive or Google Drive copy:
  they copy files while KastenFlow writes them. Use a [backup](backup.md) instead.
- Coming from Obsidian, Notion or another app? See [Coming from another app](import.md).

## Make it yours

- **Customize sidebar**, at its end, chooses which views are there. The button at the lower
  right of the sidebar opens all the others.
- **Settings → Appearance** has light and dark, sizes, and what makes reading easier: more
  contrast, more space between lines and letters, underlined links and larger buttons.
- **Settings → Keyboard shortcuts** changes any key.
- **Settings → Plugins** switches off what you do not need: see [Plugins](plugins.md).

## Updates

Turn on **Check for new versions** in **Settings → About**. KastenFlow then asks GitHub once
a day whether there is a newer version, and sends nothing else. **Install and restart** checks
the download's signature, saves what is open and starts the new version. Your vault stays
where it is.

## When something is wrong

**Settings → Privacy and safety → Vault health** says how the vault stands: saving, backup,
broken links, second copies of a page. Looking changes nothing. If a page cannot be saved,
KastenFlow says so and keeps what you wrote.

## All guides

| | |
| --- | --- |
| Start | [What is new](whats-new.md), [All keys](keys.md), [Coming from another app](import.md) |
| Write | [Pages](pages.md), [Keys while you write](writing-keys.md), [Tables and databases](databases.md), [Widgets](widgets.md), [Smart pages](smart-pages.md) |
| Plan and find | [Your day](day.md), [Projects](projects.md), [Whiteboards and diagrams](whiteboards.md), [Find things again](search.md) |
| Show and share | [Slides](slides.md), [Presenting](presenting.md), [Animations](animations.md), [Publish a page](publishing.md) |
| Read | [Papers and references](papers.md), [Keep things from the web](captures.md), [LaTeX](latex.md) |
| Safe and everywhere | [GitHub sync and backup](backup.md), [Your notes on your phone](on-your-phone.md) |
| AI and plugins | [The chat](chat.md), [Agents](agents.md), [Automations](automations.md), [MCP tools](mcp-tools.md), [Plugins](plugins.md) |
| Reference | [The command line](command-line.md), [Vault format](vault-format.md), [Deck format](slides-format.md), [Third-party software](third-party.md) |
