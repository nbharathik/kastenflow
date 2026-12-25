# KastenFlow web viewer

A small web app that reads a KastenFlow vault from its private repository on GitHub, on a
phone first, and adds new notes to it. It is a static page: there is no server of ours, and
it talks to `api.github.com` and to nothing else. The guide for people who use it is
[Your notes on your phone](../../docs/on-your-phone.md).

- [What a capture looks like](#what-a-capture-looks-like)
- [How the token and the notes are kept](#how-the-token-and-the-notes-are-kept)
- [One address shared with other pages](#one-address-shared-with-other-pages)
- [Reading from GitHub](#reading-from-github)
- [How it is built](#how-it-is-built)
- [Working on it](#working-on-it)

## What a capture looks like

Every capture is a new file and a commit of its own, on the branch the viewer reads. The
viewer never changes or deletes a file. Whoever takes captures in relies on this format;
`src/capture/file.ts` writes it and `src/capture/capture.test.ts` holds it still.

The path is `inbox/web/<date>-<time>-<id>.md`, such as
`inbox/web/2026-10-07-184233-01K6Z3M0V7Q2N5W8R4T6Y9XBCD.md`. Date and time are the phone's
own, and the id is a new ULID, so two phones never make the same file.

| Key | Always | What it holds |
| --- | --- | --- |
| `id` | yes | The ULID of the file name. The same capture sent twice has the same id and path. |
| `title` | yes | See below. |
| `type` | yes | `card` |
| `created`, `updated` | yes | When it was written, in the phone's own time with its offset: `2026-10-07T18:42:33+02:00`. Not when it was sent. |
| `capture` | yes | `web` |
| `journal` | only for a journal line | The day it belongs to, `YYYY-MM-DD`, by the phone's calendar. It means this only in a file under `inbox/web/` with `capture: web`: in any other note the key is the person's own. |
| `url`, `tags: [capture]`, `props` | only for a link | `props` holds `url`, `site`, `captured` (the day) and `via: web`, as cards made from a web page have. |

**A note** for the inbox:

```markdown
---
id: 01K6Z3M0V7Q2N5W8R4T6Y9XBCD
title: Ask at the harbour when the last boat goes back
type: card
created: 2026-10-07T18:42:33+02:00
updated: 2026-10-07T18:42:33+02:00
capture: web
---
The timetable on the wall is from last year.
```

**The title** follows the desktop app's rule for quick captures. The first line that is not
empty becomes the title and the other lines the body, so nothing stands there twice. A long
first line gives its first sentence when that is short, else its first words and a "…", and
then the body keeps the line whole. So does the body when the line would lose something as
a title: a to-do's box, a link's address, code. A text without words is called "Quick note".

**A journal line** has `journal: <day>`, and its body is always the whole text, the first
line included. To take it in, append the body to that day's journal page. Several lines of
one day go in by `created`, the oldest first. The `title` is only there for lists. The desktop
app does this at its next sync, and leaves notes without `journal` in the inbox.

**A link** is a capture with exactly one web address, alone on its line. The address goes
into `url` and `props.url` and stays in the body as well.
Something shared from another app waits beside the note box until the person adds it. It arrives as its title, its words and its link, each on
lines of their own and each once, and then follows the same rules.

Line ends are `\n`, the text is UTF-8, and the commit messages are "Add a note from the web"
and "Add a journal line from the web".

## How the token and the notes are kept

- The token is in the browser's own database (IndexedDB) of this page, on this device. It
  is sent in the `Authorization` header to `api.github.com` and nowhere else. It is never in
  an address, a message, an error, a cache or the service worker.
- The notes, the search index and the pictures that were opened are in a second database.
  They are as safe as the phone itself: a device without a lock shows them to whoever holds it.
- **Sign out and forget this device** ends the worker and deletes the databases, the token first and
  each one's rows before the database itself. If another page holds one, it says so. A visit without
  an account deletes notes that were left. What was not sent, saved or added is lost by it, and it
  says so before.
- Notes never become HTML. A page is parsed into a tree of known pieces (`src/render/`), and
  React makes elements from those. What the tree does not know is shown as the text it is.
- The page's policy (`build/plugins.ts`) lets it run only its own scripts, connect only to
  `api.github.com`, and show only its own pictures and ones out of its memory. It demands
  trusted types, so that no text can become HTML or a script by mistake. Pictures from other
  places on the web are named, not loaded: loading them would tell those places what is read.
- `.kasten`, `trash` and `templates` are never fetched, but for `templates/macros.tex`: the person's
  own maths commands, for the formulas.

## One address shared with other pages

Browsers keep pages apart by origin, which is the name in the address, such as
`https://<owner>.github.io`. Everything published there, in any folder and from any repository
of the same owner, is **one origin**: this viewer, the demo beside it, and any page published
there later. A script that runs on one of them could open the viewer's databases and read the
token. No page can prevent this from inside.

What the viewer does about it:

- its databases and caches have names of their own, and its service worker answers only for
  its own folder;
- its own policy is strict, and it does not run inside a frame of another page;
- the build refuses to publish it with a weaker policy (`scripts/build-site.mjs`), and the
  demo beside it runs only its own scripts and connects only to its own origin;
- the token people are asked for opens one repository and nothing else, and runs out.

What whoever publishes pages there has to do: **never publish a page on this origin that runs
scripts somebody else wrote**, notes published as pages included. Give those an origin of
their own (another owner or a domain of their own), or a policy without scripts. For the
strongest separation, publish the viewer itself on a domain of its own.

## Reading from GitHub

The viewer reads and writes the branch the desktop app sends the vault to. Unless a person names
one, that is the repository's default branch if it holds a vault (a `.kasten` folder at its top),
else `main` if that does (`src/github/branch.ts`). A branch named `kasten/recovered-…` is never
taken: it is the older history of a backup somebody rewrote. The branch is kept with the token.
When it is gone from GitHub, the viewer looks again in the same way and sends there what still
waits; a capture that reached the old branch is not sent a second time.

One request asks for the list of files with their hashes. When nothing has changed, GitHub
answers that without counting it. Only files with a new hash are fetched, up to 60 in one
request through GitHub's GraphQL endpoint (`api.github.com/graphql`), and each text is checked
against its hash. Where a token may not use that endpoint, files come one by one, which is much
slower for a first visit with many notes. Both ways leave a reserve of requests for opening
notes and sending captures, and wait, saying until when, once GitHub's hourly limit is used up.

GitHub may also ask to slow down with requests of the hour left, sometimes only in the words of
a 403. That is a wait too, never a fault of the token, and the viewer keeps to it: only a person
who taps **Try now** is quicker.

A capture is kept on the device first, then sent as a new file. When an answer is lost on the
way, the viewer looks whether the file was ever there before it sends it again. A capture that
GitHub refuses by itself, for example under a rule against secrets in files, is marked as not
sent and holds up no other; the person can edit, copy or remove it.

Several tabs may be open. They share the notes and the queue and tell each other what they sent,
only one of them sends at a time, and each keeps what is being typed in it apart (`src/app/prefs.ts`).

## How it is built

| Folder | What it holds |
| --- | --- |
| `src/render/` | Markdown to a tree, and the tree to safe HTML text for whoever needs that. No React, no browser, no network. Exported as `@kastenflow/web-viewer/render`. |
| `src/core/` | What is known of a note and of a vault: titles, days, tasks, links, folders, files by name. The same rules as the desktop app's. |
| `src/search/` | The search index and its queries. |
| `src/github/`, `src/sync/` | GitHub's API, fetching what is new, sending what waits. |
| `src/engine/` | The worker: it holds the notes, the index and their database, and has no network. |
| `src/capture/` | The file a capture becomes. |
| `src/app/` | The screens. `session.ts` is everything they can do, without any drawing. |
| `src/sw.ts` | The service worker: the page's own files, and what other apps share. |
| `src/fake/` | A stand-in for GitHub in memory, for the tests and the sample notes. |

The first load is about 180 kB compressed. KaTeX (about 80 kB and its fonts) loads with the
first formula, and the sample notes only when somebody looks at them.

## Working on it

```sh
pnpm --filter @kastenflow/web-viewer dev     # http://localhost:1432, with sample notes
pnpm --filter @kastenflow/web-viewer test    # no network
pnpm --filter @kastenflow/web-viewer build
node scripts/viewer-e2e.mjs                  # the whole way through in a real browser
```

The policy and the service worker exist only in the built page; the browser run covers them.
`node scripts/build-site.mjs` puts the viewer under `app/` of the website.

Apache-2.0. The licences of what it bundles are in `licences.txt` beside the built page.
