# Animations

An animation is a picture that moves and that you can touch: a pendulum you swing, a curve with a slider, a sorting
that goes one step per click. You can take a ready one, ask AI for one, or write it yourself. It is a small program kept as an
ordinary picture file: where the program can run it is alive, and everywhere else you see its still picture.

- [Add one](#add-one)
- [Use one](#use-one)
- [Pictures and films](#pictures-and-films)
- [What it is made of](#what-it-is-made-of)
- [Write one](#write-one)
- [What an agent is told](#what-an-agent-is-told)
- [How it is kept safe](#how-it-is-kept-safe)

## Add one

- **In a page**, type `/animation` to choose one that is there already, **Ask AI for an animation** or **Write an animation**
  in the same menu for a new one. Or select text and choose **Animate this**.
- **On a slide**, choose **Insert → Media → Animation…**. The window lists the ones in your notes and twenty ready ones, such as
  a sine wave, a pendulum, the water cycle or a binary search. **Ask AI…** and **Write it myself** are at the top.

![The Animation window with the animations in your notes and the ready ones](screenshots/animation-gallery.webp)

At the corner of an animation in a page are **Change it with AI**, **Edit the animation**, and a menu with **Edit the code**, **Save as…**, its
caption and its size.

## Use one

Click an animation, or reach it with Tab, and a quiet row appears: play or pause, start again, one step back, one step on,
a line of the time with a mark for each step, and full screen.

| Key | What it does |
| --- | --- |
| Space or K | Play or pause |
| Right or Page Down | The next step |
| Left or Page Up | One step back |
| Home | Start again |
| F | Full screen |

Things in the picture that you can change (a slider, a switch, something to drag) are reached with Tab as well, and moved
with the arrow keys. Start again puts them back.

A program that this computer has not met waits for a click on Play. One that was written in the app, or that you played
before, starts by itself when its file says so. Out of sight it pauses. A few run at once on a page; the others show
their still until you click them.

In a page it is a block like any picture: drag it, put it into a column, pull its right edge for the width. The
handle or the edge picks it, Enter goes into it, Escape comes back. During a talk the show's own keys play its steps
([Living animations](presenting.md#living-animations)).

On a whiteboard it plays while its card is picked, or while the mouse rests on it; a double click lets you use what is in it, Escape gives the keys back
to the board.

If your computer asks for less motion, an animation shows its still and starts only when you press Play.

## Pictures and films

Every animation can be made into:

- **a still**, which is the file itself
- **a picture of each step**, for a handout or a PDF
- **a film**: MP4, WebM or GIF. The film is drawn moment by moment and not recorded from the screen, so it never
  stutters. MP4 and WebM are offered where the system can write them; GIF always is. What goes on by itself, such as a
  pendulum, is filmed for as many seconds as its file says (8 when it says nothing).

**Save as…** in the menu of an animation makes any of them, and a **web page**: one HTML file that is alive in a browser and
needs nothing else. Only the web page holds the program and its numbers. A saved picture, a print, a copied page and a picture
put in a LaTeX document are the still alone, in light colours. A project exported as a bundle holds the whole file and the
tables and pictures it reads, because a bundle is there to be brought into a vault again.

## What it is made of

One file in `assets/`, such as `assets/pendulum.animation.svg`. It is a normal SVG picture, so a Markdown editor, GitHub,
a browser, a phone or PowerPoint shows the still without knowing anything about animations. The program, its inputs and
its settings are inside the same file as text. [The vault format](vault-format.md#animations) describes it.

A page shows it as a picture:

```markdown
![A pendulum you can swing](assets/pendulum.animation.svg)
```

A slide shows it as a picture element with that file. An older KastenFlow shows the still in both and loses nothing.

## Write one

You can write or change the program yourself. It is plain JavaScript with a small library, in the manner of
[Manim](https://www.manim.community/): make things, then say what happens to them, in order.

```js
title("Every circle has a radius");
const c = circle({ r: 60, x: 480, y: 270 });
play(create(c));
step("Let it grow");
play(c.to({ r: 140, color: "accent2" }));
```

The names, three complete examples and what makes a good one are on one page:
[skills/kasten-animations/SKILL.md](../skills/kasten-animations/SKILL.md). Twenty finished ones to look at and to start from are in
`packages/animation/gallery/`.

Three ways of writing can be mixed:

- **A story**, as above. Nothing waits and nothing runs in the background, so every moment can be drawn at any time: forwards,
  backwards, or for a film.
- **A drawing for each moment**: `draw((t, s) => { … })` with a canvas.
- **Ordinary web code** with HTML, CSS, SVG and canvas. Its timers, its clock and its chance follow the app, so it can be
  stopped and stepped too.

Colours and letters are named (`text`, `accent`, `good`) and come from the slide or the page. They change with its theme.

**Inputs** are values the program is given: words, a number, a table or a picture. They stand in the file or are a file of
`assets/`, so the numbers can change without touching the program.

The panel of an animation lists them, those the program asks for and does not have first. **Choose data** takes a table of a page, the
rows of a tag, a CSV file or a picture of the vault, or what you type. A table of a page or a tag is copied into the animation (at most
1,000 rows). When the page has newer numbers the panel says so, and **Update** brings them in and draws the still again. Nothing is
updated by itself, and when a source is gone the animation keeps the numbers it had. In a table, write numbers without spaces or signs
(`1234.5`), so that the program can count with them.

## What an agent is told

After writing, the program is run once and looked at. The answer is in plain words: whether it runs and how long it is, its steps,
each mistake with its line, and what to put right, such as words outside the picture, words over other words, text too small to
read in a room, words behind a shape or with a line through them, colours that are hard to see, a step where nothing moves or one
that is very long. With it comes a sheet of small pictures: the start, the middle and the end of each step. When the program does
not run, what was noticed before the mistake is told with it: a table asked for by a wrong name is often the reason.

An agent has one tool for animations, `animation` ([MCP tools](mcp-tools.md#animations)). It writes the program and puts it
under a heading in one change, which one undo takes back, and it is held to the same limits, locks and reviews as every other change. A
review shows the picture and the code. A program an agent wrote waits for your Allow to run before it is checked and drawn. Until then,
and while the app is closed, the file has a plain picture that says "Not drawn yet". A file that came from elsewhere is never run for
an agent.

With `batch` an agent makes a whole page with its animations, at most five, in one change and one undo.

On a slide it is the same tool. There a program that does not run is not placed, and the slide and the vault stay as they were.
KastenFlow has to be open, because its window is what runs the program. The file and the change to the slide are one step to undo.

## How it is kept safe

- The program runs in a sealed frame. It has no network, no way to open a page or a window, and nothing of the app: no
  note, no path, no name and no command. All it is given is its own inputs. Only the one program runs in it: a script it writes into the
  page, or into a page inside that page, does not.
- Work that does not end is ended after a second, with its line: a loop, a function that calls itself for ever, or many small pieces
  without a break. A program that stops answering, sends far too much or needs too long for every picture is ended.
- One thing cannot be stopped from the inside: a single step of the browser itself that takes very long, such as a badly built regular
  expression or `new Array(4e8).fill(0)`. On a system where the frame shares the app's process, the app waits with it. If that
  happens, the animation waits for a click the next time.
- One small way out is left. A program can send its own frame to another address. The page is never opened and the animation is ended
  at the first try, but the browser may already have looked up the name of the host, and a name can hold a few words. This is why a
  program that nobody here has seen waits for a click.
- It never keeps the keyboard. Keys it has no use for go to the page or the show.
- The still is cleaned like every other picture: no scripts, no links to the web.
- Published pages run no scripts. They show the still.
