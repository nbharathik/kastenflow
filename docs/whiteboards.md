# Whiteboards and diagrams

A whiteboard is a free space for notes, stickies, drawings and the arrows between them. A
diagram is a flowchart or an architecture drawing made in an editor of its own. Use a
whiteboard to think, and a diagram when the boxes have to stand in line.

![A whiteboard with two cards joined by an arrow and a sticky, in one section](screenshots/whiteboard.webp)

- [Make a whiteboard](#make-a-whiteboard)
- [Put things on it](#put-things-on-it)
- [Connect things](#connect-things)
- [Move around](#move-around)
- [Brainstorm](#brainstorm)
- [Turn stickies into notes or to-dos](#turn-stickies-into-notes-or-to-dos)
- [Work without a mouse](#work-without-a-mouse)
- [Present, save or share a whiteboard](#present-save-or-share-a-whiteboard)
- [Rename, copy or move a whiteboard](#rename-copy-or-move-a-whiteboard)
- [Diagrams](#diagrams)

## Make a whiteboard

Open **Whiteboards** (`G` and then `W`, or the grid button at the foot of the sidebar) and
press **New whiteboard**. Start from an empty one or from a small picture: sections, a
weekly plan, a timeline, a retrospective or SWOT.

In a project, press **+** on the **Whiteboards** card of its page. In a page, type
`/whiteboard` to put one between your paragraphs.

To use one of yours as a start for others, choose **Save as a template…** in its ••• menu, at
the top right.

## Put things on it

The strip at the left has the tools. Each has a key.

| Key | What you get |
| --- | --- |
| `C` | A card: a note of your vault, shown on the whiteboard |
| `S` | A sticky: a few words that live only here |
| `R`, `O` | A rectangle, an ellipse. More shapes are beside the tool |
| `D`, `X` | The pen and the eraser |
| `G` | A section around what is chosen |

- **A note you have:** drag it from the sidebar onto the whiteboard. The same note can stand
  on several whiteboards, and what you change in one place shows in all of them.
- **Anything you copied:** press `Ctrl+V`. Pictures and files become cards, a web address
  becomes a link, and other text becomes a sticky. If the text has several parts, the notice
  offers to split it into one sticky for each.
- **A link, a note or another whiteboard:** they are under **More** in the strip.

A click chooses a thing, and a double click writes in it. A double click on empty space
makes a new card; **More** in the strip can make that a sticky instead.

Press `1` to `9` to colour what is chosen, and `0` to take the colour off. `Delete` takes a
card off the whiteboard, and its note stays in your vault. `Ctrl+Z` takes back your own
steps, also after you were on another whiteboard.

## Connect things

Press `L` and drag from one thing to another, or click one and then the other. Let go on
empty space and a new sticky is made there, already joined. Double-click an arrow to write
on it, and right-click it for its colour and its ends.

If the other thing is far away, right-click the first, choose **Connect to…** and type the
other's name.

**Layout → Mind map** in the whiteboard's ••• menu arranges connected cards as a tree. To
start one from a page's headings and lists, choose **View → Mind map from this page** in the
page's ••• menu.

## Move around

Scroll to pan, and hold `Ctrl` to zoom. Dragging with the right button pans too. `F` fits
everything in view, `M` shows a small map, and `Ctrl+F` finds a card, a sticky or a section.
`Ctrl+K` also finds the words on whiteboards, from anywhere in the app.

The right panel (`Ctrl+.`) lists the sections; click one to go there. `\` hides every bar
until you press it again.

Things line up with their neighbours as you drag them. Hold `Alt` to place them freely.
**Layout** in the ••• menu aligns and tidies what is chosen, or everything.

## Brainstorm

Press `S`, write, and press `Ctrl+Enter` for the next sticky, as often as you like. They
line up in rows. Press `Tab` while writing and the next one is joined to this one, so that
ideas grow as a tree.

**Brainstorm with AI…** in the ••• menu adds ideas about a subject you type. It needs an
[AI provider](chat.md).

## Turn stickies into notes or to-dos

Choose some stickies and press `N`. Each becomes a note of your vault, in the same place,
with its colour and its arrows. Press `N` on cards to turn them back into stickies; their
notes stay in the vault.

`T` makes notes that hold a to-do, so they show in [Tasks](day.md#keep-track-of-tasks).

## Work without a mouse

`Tab` goes from one thing to the next, and the arrows to the nearest one that way. `Enter`
writes in it, `Space` opens a card's page beside the whiteboard, and `Alt` with an arrow
moves it. `K` starts a connection: choose the other end with the arrows and press `Enter`.
`Alt+F10` goes to the bar over what you chose, and `.` opens its menu. `Esc` lets go, one
step at a time, and `Tab` then goes to the tools. With a shape's tool, `Enter` puts one in
the middle.

`?` shows every key, and so does [the table of keys](keys.md#on-a-whiteboard).

## Present, save or share a whiteboard

- **Present:** press `P`, or the screen icon at the top right. Each section is a slide, full
  screen, from the one you chose. The arrows go on and back, and `Esc` ends it.
- **Save as a picture or PDF…** in the ••• menu saves the whole whiteboard, a section or
  what is chosen, light or dark, as a PNG, an SVG or a PDF. The words in the PDF can be
  selected and searched.
- **Copy as an outline** in the same menu copies everything as a list in Markdown, ready to
  paste into a page.
- To send somebody to one section, right-click it and choose **Copy link to this
  location**. The link works in your vault.

## Rename, copy or move a whiteboard

The ••• menu at the top right has **Rename…**, **Duplicate**, **Move to project** and
**Move to Trash**, and so has a right-click on it in **Whiteboards**. Links to it and pages
that show it follow along.

## Diagrams

Open **Diagrams** from the grid button at the foot of the sidebar, or with `Ctrl+K`. Press
**New diagram**, or drop a `.drawio` file on the view.

### Install the editor

You draw in draw.io, an open source editor that is not part of KastenFlow. **Install diagram
editor** downloads it once, about 48 MB, and checks the file before it is installed. It
is kept outside your vault, and you can remove it under Settings → Plugins → Diagrams.

Without the editor you can still look at diagrams, move them, show them in pages and
whiteboards and export them as SVG. Drawing, and PNG pictures, need it.
[Third-party software](third-party.md) has the licence.

### Draw

A diagram opens in a tab of its own and is saved as you draw. The ••• menu at the top right
has **Rename…**, **Duplicate**, **Move to project**, **Export as SVG**, **Export as PNG** and
**Copy as image**. In **Diagrams**, the ••• menu starts one from a draw.io template.

If the file changes somewhere else while you draw, your version is kept as a copy beside it,
and the tab goes on with that copy.

### Use a diagram elsewhere

- **In a page:** type `/diagram`, or write `![[Login flow.drawio]]` on a line of its own.
  Point at the picture for buttons to edit it, open it in a tab or export it.
- **On a whiteboard:** drag it there from **Diagrams**. A double click edits it.
- **On a slide:** choose **Diagram** → **Diagram…** in the deck's editor. The slide keeps a
  picture of the diagram, and **Edit diagram** on it changes both.

Each diagram is two files, `name.drawio` and an ordinary picture of it, `name.drawio.svg`.
They are renamed, moved and trashed together. The
[vault format](vault-format.md#diagrams) describes both.

### Draw with AI

**Draw with AI**, in **Diagrams** and at the top of an open diagram, opens the chat with
the diagram attached and a message for you to finish. **Check diagram**, in the ••• menu of
an open diagram, asks the chat to look for overlapping boxes, loose arrows and words that
are hard to read. **Tidy** in the same menu arranges the boxes without AI, from top to
bottom, from left to right or as a tree.

An agent you connected can draw too; [its tools](mcp-tools.md#diagrams) say how.
