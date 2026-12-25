# Send to KastenFlow: the browser extension

Sends the page you are on, a selection, a link, a picture, an area of the page or a PDF
from Chrome or Edge to KastenFlow, the notes app on your computer. A capture becomes a note tagged `capture` (the
**Captures** table lists them), in your Inbox or a project, or a quote added to a page.

It talks to KastenFlow and nothing else: every request goes to `http://127.0.0.1` (this
computer), on port 7434 unless you change it in KastenFlow's Settings. It can **add**
captures and list where they can go. It cannot read a note, change one or delete one.
KastenFlow has to be running, with **Settings → Browser** turned on; what you
send while it is not waits in the browser (see below).

## Put it in Chrome or Edge

The folder already holds the compiled code (`dist/`). To rebuild it after changing the
source, from the repository folder:

```sh
pnpm -C app exec tsc -p ../browser-extension/tsconfig.json
```

Then:

1. Open `chrome://extensions` (in Edge, `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick this folder (the one with `manifest.json`).
4. Pin the extension from the puzzle-piece menu, so its button is always there.

There is no store listing yet, so a browser restart keeps the extension, and the
browser may ask now and then whether to keep an unpacked extension. After you rebuild,
press the extension's reload button on that page.

## Pair it with KastenFlow, once

1. In KastenFlow, open **Settings → Browser** and turn the extension on.
2. Press **Pair**: a code of eight letters and digits appears. It works once, for two
   minutes and five tries.
3. Click the extension's button, and type the code. (Under **Advanced** you can set a
   different port, if you changed it in KastenFlow.)

KastenFlow gives the extension a token, which the browser keeps for this extension only.
KastenFlow keeps only a hash of it. To cut the extension off, **Revoke** it in KastenFlow's
Settings; to forget it on this side, press **Unpair this browser** in the popup.

## Send things

- **The toolbar button** opens a popup. Pick what to send (the selection, the page, or
  only its link), where it goes (Captures, a project, or a quote in a page; **Another page…**
  finds a page that is not in the list by words of its title), add a note and tags, and press **Send to KastenFlow**.
- **Note** is for your own words: why you keep it, or a to-do. It is written above the page's
  text (or above the quote) and read like anything you type in KastenFlow: "read again
  tomorrow #work" becomes a to-do with a day, and the note gets the tag. It holds up to 2,000
  characters. A page can never fill it in.
- **Right-click** a page, a selection, a link or a picture, and choose **Send ... to
  KastenFlow**. It goes to where the last send from the popup went, and the toolbar button
  shows a tick for a moment, or a mark that stays when something went wrong (the popup then says what).
- **Send picture** (right-click a picture) makes a card that shows it. KastenFlow fetches the
  picture into your `assets/` folder just after, as it does the pictures of a page you send;
  one the site does not give out keeps its web address.
- **Picture of an area** (a button in the popup, and in the right-click menu): the page goes
  dim, and you drag a box over the part you want. **Escape** cancels. Only then is a picture
  taken, of that box alone. It becomes a card in your inbox, or in the project your last
  capture went to, with the page's title and address and the day; the picture is in
  `assets/`. A very big one is made smaller so that it fits the room the browser gives.
- **Keep this PDF** (the popup's main button when the tab shows a PDF): KastenFlow fetches the
  PDF from its address into your sources, and says when it is there already. The browser
  hands nothing over, no cookies either, so a PDF behind a sign-in cannot be fetched: the
  popup then says "The site did not hand over the PDF", and you download it and drop it
  into KastenFlow.
- **Save as paper** (a button in the popup, shown when the page has tags to send): on a page of a paper or an
  article, it sends the page's own citation tags (`citation_title`, `citation_author`, Dublin Core, JSON-LD) and
  nothing of its text. KastenFlow opens a form with them to check; the paper is added to your references only when you
  confirm there, and nothing about it is looked up on the internet.

A page you already sent is not sent twice by accident. KastenFlow answers that it is saved
("Already saved on 2026-09-01"), the popup writes nothing and offers **Save another
snapshot**, which keeps a new note that points back at the first (the first one is never
touched). A right-click send of a saved page says so on the toolbar button and sends
nothing; open the popup to keep another snapshot. A selection or a picture sent that way
stays in the popup's list until you choose, and so does a page with a note of yours. A quote added to a page is never held back.

A capture for a project or a page that is gone by then goes to your Inbox, and says so.

Each capture is one change in KastenFlow's history, and **Undo** takes it back.

## What it may do, and why

| Permission | Why |
| --- | --- |
| `activeTab` | Read the page you are on when you press the button or use the menu, and no other; and take the picture of an area once you have drawn its box. |
| `scripting` | Run the small reader (`src/page.ts`) in that page: its selection, and the page without scripts and styles; and lay the overlay for a box over it (`src/area-pick.ts`). |
| `contextMenus` | The right-click entries. |
| `storage` | Keep the token KastenFlow gave, the port, where the last capture went, and the captures that wait to be sent. |
| `http://127.0.0.1/*` | Reach KastenFlow on this computer. No other address is ever contacted. |

Before each request that carries the token, the extension asks KastenFlow to show that it knows
the pairing: it sends a fresh random number and nothing else, and KastenFlow answers with an
HMAC-SHA-256 over the number and its port, keyed with the hash of the token it keeps. Without
the right answer the extension takes KastenFlow for closed: no token and no capture goes out,
and what you send waits in the browser.

KastenFlow only answers a request that has the exact host `127.0.0.1:<port>`, an extension's
`Origin` and a token that was paired from that same extension (the question above and the
pairing itself come without one). It sends no CORS headers
and refuses preflight requests, so no web page can talk to it.

## If it cannot reach KastenFlow

What you send is kept in the browser first and leaves it only when KastenFlow has it, so
closing the popup or the browser half-way loses nothing. It waits there while KastenFlow
is closed, is switched off or has not been paired, and goes with your next capture, when
you open the popup, or when the browser starts. The toolbar button shows how many wait;
the popup lists them with the reason, and **Remove** takes one out. One that KastenFlow
cannot keep, or was too slow over twice, stays there until you press **Try again** or
**Remove**, and those behind it go on. Up to 20 captures or
4 MB are kept. Past that a capture is not taken, and the extension says so.

- **"KastenFlow did not answer"**: KastenFlow is closed, the switch in Settings → Browser
  extension is off, or the port there is not the one in the popup's Advanced field.
- **"is not the KastenFlow this browser is paired with"**: something else uses that port.
  Nothing was sent. Open KastenFlow and look at the port in Settings → Browser.
- **"Update KastenFlow"**: this KastenFlow cannot show that it knows the pairing yet. What you
  send waits, and goes once KastenFlow is updated. (An older extension goes on working with a
  newer KastenFlow.)
- **"too old to take a note"**: this KastenFlow is from before notes. What you sent waits in
  the browser with its note, and goes once KastenFlow is updated.
- **"does not know this browser's pairing"**: it was revoked. Press **Unpair this browser** in
  the popup and pair again, as above; what waits is sent then.
- **The popup says "Failed to fetch" style trouble even with KastenFlow open**: check that
  the extension was loaded from this folder, and that its host permission shows
  `127.0.0.1` on its details page.
- **"This KastenFlow is too old for that"**: update KastenFlow; the extension is newer than it.
- Pages the browser keeps to itself (`chrome://`, `edge://`, the web store) cannot be
  read by any extension: only their link can be sent, and only if it is a web address. No
  picture of an area can be taken there, and often not in the browser's PDF viewer.

## The code

Plain TypeScript, no packages, compiled by `tsc` into `dist/`. `src/client.ts` is the
requests and `src/hello.ts` the check before them; `src/capture.ts` shapes a capture under KastenFlow's 2 MB limit; `src/area.ts`,
`src/area-pick.ts` and `src/crop.ts` are the picture of an area;
`src/waiting.ts` keeps the captures in the browser and `src/deliver.ts` sends them;
`src/background.ts` and `src/popup*.ts` are the right-click menu and the popup. Only
`src/browser.ts`, the two `*-main.ts` entries and the overlay touch the browser's own `chrome`
object, so the rest runs under test with a stand-in for it.
