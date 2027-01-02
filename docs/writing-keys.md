# Keys while you write

What Enter, Backspace, Tab, Delete, Escape and the arrows do in each kind of block of a
[page](pages.md). The keys of the whole app are in [All keys](keys.md). On a Mac, Cmd stands
for Ctrl and Option for Alt.

One rule holds everywhere: a key never throws words away. Backspace at the start of a
block first takes off what the block is (a heading becomes text, a list item becomes
text), and only then joins it to the block above.

- [In every block](#in-every-block)
- [Moving a block with the mouse](#moving-a-block-with-the-mouse)
- [Text and headings](#text-and-headings)
- [Lists and to-dos](#lists-and-to-dos)
- [Toggles, callouts and quotes](#toggles-callouts-and-quotes)
- [Tables](#tables)
- [Columns](#columns)
- [Code](#code)
- [Formulas](#formulas)
- [What you can type](#what-you-can-type)
- [Copy and paste](#copy-and-paste)
- [Press anything without the mouse](#press-anything-without-the-mouse)

## In every block

| Key | Does |
|---|---|
| **Shift+Enter** | A new line in the same block (in a heading or a title it is the same as Enter) |
| **Ctrl+A** | Picks the text of the block; again, every block of the page. In a table: the cell, the table, the page. **Escape** lets go, with the cursor where it was |
| **Escape** | Picks the block; once more puts the cursor back in its text, or closes the peek the page is in |
| **Ctrl+Shift+Up**, **Ctrl+Shift+Down**, or **Alt+Shift+Up**, **Alt+Shift+Down** | Move the block up or down. From the first or last place in a toggle, a callout or columns it goes out to just above or below them; from a nested list it goes one level out |
| **Alt+Enter** at a link | Opens it, a page or a web address; with Shift, to the right |
| **Ctrl+/** | Opens the menu of the block |
| **Ctrl+Alt+0** to **Ctrl+Alt+8** | Turn the block into text (0), a heading (1 to 3), a to-do (4), a list (5), a numbered list (6), a toggle (7) or code (8) |
| **Ctrl+Shift+H** | Gives the selected words the last colour you picked, or **Highlight** (`==words==`), from the colour button over them |
| **Ctrl+Shift+M** in a talk | Says the block instead of showing it on the slide, or shows it again |
| **Ctrl+Alt+M** | Writes a comment on the selected words, or on the block the cursor is in |
| **F8**, **Shift+F8** | Go to the next or the previous open comment |
| **Up** on the first line | Goes to the page's title; **Down** there comes back, and **Enter** gives a new line to write on |
| **Ctrl+Z**, **Ctrl+Shift+Z** | Take back one thing you did, and do it again |

The arrows pass a picture, a line, an embed or a formula by picking it; the next press goes
on into the text after it. Letters never take its place: what you type beside a board, a
database or another embed goes on a line of its own, and **Backspace** there picks the embed
before it removes anything. The arrows never go into a toggle that is folded.

Home, End, Page Up and Page Down do what they do everywhere else.

With a block picked:

| Key | Does |
|---|---|
| **Up**, **Down** | Pick the block seen above or below, in and out of lists, toggles and columns |
| **Shift+Up**, **Shift+Down** | Pick more blocks, or fewer |
| **Enter** | Puts the cursor in it; below a picture, a line or an embed it starts a new line |
| **Backspace**, **Delete** | Remove what is picked |
| **Ctrl+D** | Makes a copy below |
| **Tab** | Leaves the text |
| Letters, **Space** | Nothing |

Tab does nothing in plain text, so that it never moves you out of the page by accident.
To leave the text with the keyboard, press Escape and then Tab.

## Moving a block with the mouse

Click a block, or rest the mouse in the margin beside it, and its handle is there. Drag it. A
blue line shows where it lands, starting at the level it will have; where there is no line,
letting go changes nothing. Move left or right to go out of a list or toggle, or in; an item
held to the right goes under the item above it. Rest on a folded toggle and it opens.
**Escape** lets go and leaves everything as it was.

## Text and headings

| Key | In text | In a heading |
|---|---|---|
| **Enter** | A new block; in the middle, the rest goes with it | At the end, a line of text; in the middle, a second heading; at the start, an empty line above |
| **Backspace** at the start | Joins the line to the one above; picks a picture or a line above it first | Makes it text |
| **Delete** at the end | Joins the next block to this one | The same |

## Lists and to-dos

| Key | Does |
|---|---|
| **Enter** | A new item. In an empty item: one level out, and from the first level out of the list |
| **Backspace** at the start | One level out; at the first level, the item becomes text |
| **Delete** at the end | Joins the next item to this one; the items under it stay |
| **Tab**, **Shift+Tab** | One level in, one level out, with everything under the item |
| **Ctrl+Enter** in a to-do | Ticks it, or takes the tick off |

A new to-do starts without a tick, also after a ticked one. The first item of a list has
nothing to go under, so Tab does nothing there. A to-do with no words yet does not count
as an open one in Tasks.

## Toggles, callouts and quotes

The title of a toggle or a callout is text like any other: it can hold bold words, links
and formulas.

| Key | Does |
|---|---|
| **Enter** in the title | Goes to a new line inside, with the words after the cursor |
| **Enter** on an empty last line inside | Leaves the toggle, the callout or the quote |
| **Backspace** at the start of a toggle's title | Takes the toggle off; everything in it stays |
| **Backspace** at the start of a callout's title | The title becomes the first line inside |
| **Backspace** at the start of the first line inside | Joins it to the title. Without a title, or in a quote, it takes the box off |

Alt+click on the arrow of a toggle folds or unfolds every toggle beside it.
What you fold stays folded when you come back to the page. It is remembered on
this computer; the file does not change.

A callout written with `+` or `-` after its kind (`> [!tip]-`) folds with the arrow beside
its title, as in Obsidian, or with **Ctrl+Enter** inside it. Folding only changes how it looks: `+` and `-`
say how it starts. The icon of a callout opens a menu that lets it fold, or adds a title.

## Tables

| Key | Does |
|---|---|
| **Tab**, **Shift+Tab** | The next cell, the cell before. Tab in the last cell adds a row |
| **Enter** | The cell below; from the last row, out of the table |
| **Shift+Enter** | A new line in the cell |
| **Enter**, **Tab** with cells picked | Into the first of them; on from the last |
| **Backspace** at the start, **Delete** at the end | Nothing: a cell never runs into the next one |
| **Alt+Shift+Up**, **Alt+Shift+Down** | Move the row, or the rows picked. The header stays first |
| **Alt+Shift+Left**, **Alt+Shift+Right** | Move the column, or the columns picked. On a Mac, only picked ones |
| **Escape** | Picks the table; the same keys then move all of it |

Click in a cell, and a small handle stands at the edge for its row and one for its column:
drag it to move the row or column, or press it for a menu that adds, copies, moves, clears or
deletes it. In the last row and the last column, **+** at the edge adds one more. The same
is in the menu of **Ctrl+/**. While you pick cells with numbers, a line under the table shows
their sum and average.

## Columns

Inside a column every key does what it does elsewhere. Backspace at the start of a column
and Delete at its end do nothing. **Alt+Shift+Left** and **Alt+Shift+Right** take the block
to the column beside it.

## Code

| Key | Does |
|---|---|
| **Enter** | A new line of code |
| **Tab**, **Shift+Tab** | Indent the line, or take the indent back |
| **Up** on the first line, **Down** on the last | Leave the code |
| **Ctrl+A** | Picks the code; again, every block of the page |
| **Ctrl+Enter** | Leaves the code, to a new line below |
| **Backspace** at the start of a block with one line | Makes it text |
| **Escape** | Picks the block, so that Tab and the arrows leave it |

## Formulas

A formula inside a sentence:

| Key | Does |
|---|---|
| **Left**, **Right** beside it | Pick the formula; once more goes past it |
| **Enter** on it | Opens a small field with its TeX |
| **Enter**, **Escape** or **Tab** in the field | Close it, with the cursor after the formula |

A formula on its own line:

| Key | Does |
|---|---|
| **Enter** | A new line of TeX; after a line with only `$$`, leaves the formula |
| **Up**, **Down** at its edge | Leave the formula |
| **Escape** | Picks it |

## What you can type

| Typed | Makes |
|---|---|
| `# `, `## `, `### ` | A heading |
| `- `, `1. ` or `1) `, `[] `, `[x] ` | A list, a numbered list, a to-do, a ticked to-do |
| `> `, `" ` | A toggle, a quote |
| `---` | A line across the page |
| ```` ``` ```` and a language, then Space or Enter | A block of code |
| `$$ ` | A formula on its own line |
| `\|3x2\| ` | A table with 3 columns and 2 rows |
| `> [!tip] ` | A callout |
| `**bold**`, `*slanted*`, `~~struck out~~`, `==highlighted==`, `` `code` ``, `$x^2$` | What they say |
| `@2027-01-01 ` | A link to that day |
| `->`, `<-`, `<->`, `=>` | Arrows |
| An address, or `[words](address)` | A link |

Backspace right after bold words, a formula or an arrow was made gives you back the
characters as you typed them; right after a heading or a list was made, it is text again.
`5 * 3 * 2`, `a_b_c` and prices such as `$5 and $10` stay as they are.

## Copy and paste

Text, lists, tables, code and links keep what they were when they come from a web page,
Word, a spreadsheet or another note. Markdown is read as Markdown. **Ctrl+Shift+V** pastes
the plain words only. What you copy out of a page arrives formatted in Word or a mail, and
as Markdown in a plain text field.

Cells pasted into a table fill it from the cell you are in, and the table grows if it needs
to. In an empty line they become a new table. Cells you copy go into a spreadsheet as cells.
A web address pasted over picked words links them.

## Press anything without the mouse

Press **F4** (or **Ctrl+;**), also while you write, and everything in view that can be pressed gets
one or two letters: buttons, links, tabs, rows and fields. Type the letters and it is pressed.
**Backspace** takes a letter back. **Escape**, a click or a scroll takes the letters away.
Settings → Keyboard shortcuts changes the key.
