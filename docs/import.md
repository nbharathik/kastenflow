# Coming from another app

Bring your notes in from Obsidian, Notion, Logseq, Roam, Evernote, Bear, Apple Notes, Heptabase,
a project exported from KastenFlow, or any folder of Markdown files. The original is only read,
never changed.

- [Bring your notes in](#bring-your-notes-in)
- [What becomes of what](#what-becomes-of-what)
- [To-dos and outlines](#to-dos-and-outlines)
- [What stays behind](#what-stays-behind)
- [Import the same notes again](#import-the-same-notes-again)
- [On the command line](#on-the-command-line)

## Bring your notes in

1. Open **Import**, in **All views** at the foot of the sidebar, or choose **Import notes…** in the
   palette.
2. Choose the app you come from. The view says how to get your notes out of it.
3. Choose the folder or the export file with **Browse…**, paste its path, or drop it on the window.
   A zip file does not need unzipping.
4. Press **See what would come in**. You see how many pages, journal days, to-dos, pictures, files
   and whiteboards there are, what will be changed on the way, and what cannot come over.
5. Press **Import**. Until then nothing is written.

![The Import view with Notion chosen: the apps to come from, three steps to export, and fields for the folder and the project](screenshots/import.webp)

Everything arrives as one project, and journal days join your journal. It is one change: **Undo the
import** takes it back whole. In the project a page called "Import report" keeps the list of what
was changed and what stayed behind, with links to files that no page uses.

A large import goes on while you open another view. You see how far it is, and **Cancel** stops it
with nothing written. If the app or the computer stops in the middle, what was written so far is
taken back the next time the vault opens, and you are told.

## What becomes of what

| From | What to know |
| --- | --- |
| Obsidian | Use the vault's own folder. Folders become pages with sub-pages, daily notes journal days, and canvases whiteboards. Links, embeds, callouts and aliases go on working. A link to one block (`^id`) becomes a link to its page that shows the block's words. Dataview queries and comments (`%%`) stay as text. |
| Notion | Export as Markdown & CSV, with sub-pages. Pages keep their nesting, without the ids in their names. A database becomes a tag with its columns, and each row a page: see [Databases from Notion](#databases-from-notion). A CSV file attached to a page stays a file. Dates you mentioned become links to days. |
| Logseq | Use the graph's own folder. You get journal days and pages; `___` in a name makes a folder. Empty pages and days are named, not made. |
| Roam | Export all as JSON. Daily notes become journal days. Pictures stay on Roam's servers, as links. |
| Evernote | The `.enex` file of a notebook, or a folder of them. Pictures, files, tags, dates and reminders come along; a task becomes a to-do with its due date. Encrypted text stays behind and is named. |
| Bear | Export as TextBundle to keep the pictures. |
| Apple Notes | A folder of notes exported as Markdown, HTML or text. |
| Heptabase | A backup: cards, whiteboards with everything in its place, and journal days. What was in its trash is named, not brought over. |
| KastenFlow | The folder that **Export a project…** made. What clashes with something you have is renamed or kept, and the preview says which. |

## Databases from Notion

In Notion, choose **Export**, then **Markdown & CSV** with sub-pages. The HTML export is not read. The export does not say what kind a column is, so Import reads it from the values, and tells you the kind it chose for each column before anything is written.

| In Notion | Here |
|---|---|
| Date | A date, with its time. A range gets a second property for its end, such as `when_end`. A time zone written as `(GMT+2)` is kept; one written in letters, such as `(EST)`, is named in the report. Dates such as 03/04/2024 stay text unless another one in the column shows which number is the day. |
| Number | A number. A currency or percent goes into the property's name, such as `budget_eur` or `progress_percent`. |
| Status, select, multi-select | A choice, or several. Not started, In progress and Done, or High, Medium and Low, stand in that order; others as they come in the table. The export has no colours, so the choices get the app's own. |
| Relation | Links to the pages, in another database of the same export too. A page that is not in the export stays as its name on the row's page. |
| Checkbox, URL, e-mail | A checkbox, a link, a link that writes an e-mail. |
| Phone, text, formula, roll-up | As the export has them. A phone number stays text. |
| Person | A name, as a choice or as text. |
| Created and last edited time | Dates, and the page's own dates as well. |
| Files | Pictures and links on the row's page. |

When the values of a column are of several kinds, it is text and each value stays as it is written. The lines at the top of a page that repeat its values are taken off, since they are properties now; a line that says something else than the table stays.

The export holds no views. Import makes a table, a board when a column says how far each row is, and a calendar when there is a date. If the export has the columns one view showed, the first table shows the same ones. Filters and sorting are not in the export. The rows are in the order of the export, up to 1,000 of them.

When you import a later export into the same project, new rows come in. A new column's values are on the pages, but the tag keeps its properties as you have them, and the report names the column so that you can add it.

On the command line: `kastenflow import FOLDER` (add `--dry-run` to only look).

## To-dos and outlines

**To-dos** become `- [ ]` and `- [x]`. One under way (`DOING`, `NOW`, `[/]`) starts with "Doing:", one
that waits with "Waiting:", and one that was cancelled is ticked and starts with "Cancelled:". A
deadline becomes the to-do's date; without one, the scheduled day does.

**Outlines from Logseq and Roam** become pages that read well, and no words are lost. Each outermost
bullet becomes a paragraph, and what is indented under it stays a list below it. Headings stay
headings, and a run of short bullets, to-dos or numbered steps stays a list. `key:: value` at the top
of a page becomes a property. A `((block))` link becomes a link to its page that shows the block's
words.

## What stays behind

The report names what was not read: hidden files and folders, `node_modules`, and links in the
folder that lead to another place.

A web page (`.html`) becomes a page of its text. If it holds more, such as a form, a drawing or a
script, the original file is kept and linked too. A note in an old text encoding and a damaged
canvas stay as files of the project.

## Import the same notes again

Import the same folder once more and only what is new comes in, into the same project. A page that
changed in the folder is brought up to date if you have not edited it here. If you have, yours
stays and the report names it. Pages you moved, renamed or put in the trash stay as you left them.

To bring everything in a second time, give the project another name.

## On the command line

`kastenflow import FOLDER` does the same. Add `--dry-run` to only look. More in
[The command line](command-line.md).
