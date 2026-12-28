# Find things again

Search for words, narrow a list, keep a search under a name, or follow the links between
your notes.

- [Go to a page you know](#go-to-a-page-you-know)
- [Search in everything](#search-in-everything)
- [Narrow a search](#narrow-a-search)
- [Find text you removed](#find-text-you-removed)
- [Browse all notes](#browse-all-notes)
- [Keep a search as a collection](#keep-a-search-as-a-collection)
- [Find and replace](#find-and-replace)
- [See what belongs together](#see-what-belongs-together)
- [Look at the graph](#look-at-the-graph)
- [Merge notes or split a long page](#merge-notes-or-split-a-long-page)

## Go to a page you know

Press `Ctrl+K` and type a few letters of its name. `↑` and `↓` choose, and `Enter` opens it.
The same list finds words in your pages, on whiteboards and in diagrams, and every command
of the app. Start with `>` to see only commands.

## Search in everything

Press `Ctrl+Shift+F`. Search lists every page that has your words, with the sentences they
stand in, and shows the chosen page beside the list at that place.

![Search with a list of pages and the sentences found at the left and the chosen page at the right](screenshots/search.webp)

- `↑` and `↓` go through the list. `F3` and `Shift+F3` go to the next and the previous
  result, also while you are in the page beside it.
- `Enter` opens the page at the place that was found.
- **Pick several pages** with the box at the left of each, or `X`, and the bar changes all of them.
- **On whiteboards and in diagrams** stands below the pages. Opening one goes to the very sticky or
  box.
- `Space` closes the page beside the list and shows it again, once you have clicked a result.
  In the field it types a space.

You need not be exact. Capitals, accents and the order of the words do not matter, and the
beginning of a word is enough. If a word is nowhere in your notes, the nearest one that is
there is used, and Search says so. Pages with most of your words, but not all, come last
under **Close matches**.

If nothing is found, Search offers what else you can do. **Search by meaning** is one of
them once you have set it up under Settings → AI: it finds notes about the same thing in
other words. For that, the text of your notes goes to the AI provider you choose there.

## Narrow a search

The buttons under the field filter by kind, project, tag and when a page was changed. They
write their part into the field, so you can type it too, and combine as many as you like.

| Type | To find |
| --- | --- |
| `"old notes"` | These words exactly as written |
| `#paper` or `tag:paper` | Pages with a tag |
| `project:photo-organiser` | Pages in a project, by the name of its folder |
| `type:card` | Only cards. Also `page`, `project` and `journal` |
| `updated:2026-09-01..2026-09-30` | Pages changed in these days |
| `created:2026-10` | Pages made in a month |
| `on:2026-10-06` | Pages made or changed on a day |
| `after:2026-09-01`, `before:2026-10-01` | Pages from after or before a day |
| `under:"library/my page.md"` | A page and all pages inside it |

## Find text you removed

Turn on **Also in old versions** in Search. Sentences you once took out of a page then stand
under the other results, with the page, the day and who removed them. `Enter` opens the
page's history there, and **Restore** puts the text back.

You can turn this off under Settings → Privacy and safety → **Search in old versions**.

## Browse all notes

**All notes** (`G` and then `L`) shows every note as a card or in a table. Use it when you
do not know the words, but do know the kind, the tag or the time.

- The filter button narrows by type, project, tag and date. **On no whiteboard** and **Not
  linked** find notes that are not connected to anything yet.
- The group button puts the cards under headings by type, project, tag, month or week.
- `Ctrl+click` several cards, or press `Space` on them, to tag, move or trash them together.

## Keep a search as a collection

A collection is a search with a name. It looks its notes up again each time you open it, so
it is always up to date.

In Search or **All notes**, set up what you want to see and press **Save as collection**. Or
open **Collections** from the grid button at the foot of the sidebar and start from an
example, such as **Captured this week**.

Choose a note to preview it beside the list. The ••• menu of a collection has **Pin to
Home** and **Pin to a project…**.

## Find and replace

- **In one page:** `Ctrl+F` finds, and `Ctrl+Alt+F` replaces too. **+ sub-pages** includes
  the pages inside it.
- **In many pages:** choose **Replace in many pages…** in `Ctrl+K`, or **Replace** at the
  top right of Search for the pages it found. You see each match with its new words beside
  it, and untick the pages to leave out.

All of it is one change that **Undo** takes back.

## See what belongs together

- Under a page, **May belong here** names up to three pages that share its telling words and
  are not linked yet. Click one to open it. **Link** adds a link at the end of the page, and
  the cross means you will not be offered that pair again. Settings → Pages → **Pages that
  may belong here** turns this off.
- **Links**, in the **Details** tab of the right panel (`Ctrl+.`), lists the pages that link to
  this one, the pages it links to, those that mention its name without a link, the whiteboards
  it is on and similar notes. **Link it** turns a mention into a link.

## Look at the graph

The graph draws your pages, whiteboards and decks as dots and the links between them as
lines. Choose **Open graph** in `Ctrl+K`, or **Graph around this page** for one page and its
neighbours.

- **Whole vault**, **A project** and **A page** choose how much you see. For a page you also say how
  many links away.
- Type a title in the find field (`/`) and press `Enter` to go to it.
- Click a dot to open it beside the graph. Drag a dot onto another to link the two, or onto
  empty space to make a page that is linked from it.
- A hollow dot is a page that a link names and nobody has made yet. Click it to make the
  page.
- The filter button hides kinds, pages with no links and missing pages, or shows only some tags.

## Merge notes or split a long page

You do not merge or split pages by hand. The app proposes it, and you decide.

- **Tidy this project…** in a project's menu finds pages that are there twice and pages that
  are very long. It needs no AI.
- **Organise with AI…** beside it, or an [agent you connected](agents.md), can propose more.

Merging puts one note at the end of the other, moves the links to it along and sends the
one left over to the trash. Splitting makes a sub-page of each big section and leaves a link
in its place. You see each change before it is made; see
[Tidy or organise a project](projects.md#tidy-or-organise-a-project).
