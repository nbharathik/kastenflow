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
| Notion | Export as Markdown & CSV, with sub-pages. Pages keep their nesting, without the ids in their names. A database becomes a tag with its columns, and each row a page. A CSV file attached to a page stays a file. Dates you mentioned become links to days. |
| Logseq | Use the graph's own folder. You get journal days and pages; `___` in a name makes a folder. Empty pages and days are named, not made. |
| Roam | Export all as JSON. Daily notes become journal days. Pictures stay on Roam's servers, as links. |
| Evernote | The `.enex` file of a notebook, or a folder of them. Pictures, files, tags, dates and reminders come along; a task becomes a to-do with its due date. Encrypted text stays behind and is named. |
| Bear | Export as TextBundle to keep the pictures. |
| Apple Notes | A folder of notes exported as Markdown, HTML or text. |
| Heptabase | A backup: cards, whiteboards with everything in its place, and journal days. What was in its trash is named, not brought over. |
| KastenFlow | The folder that **Export a project…** made. What clashes with something you have is renamed or kept, and the preview says which. |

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
