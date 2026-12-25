# Keep things from the web

Keep an article, a passage, a picture or a PDF in your vault, so it is there when the web page is
gone. You can send it from Chrome or Edge, from the browser tab inside KastenFlow, or by pasting
its address.

- [Paste an address](#paste-an-address)
- [Set up the browser extension](#set-up-the-browser-extension)
- [Send from your browser](#send-from-your-browser)
- [Browse inside KastenFlow](#browse-inside-kastenflow)
- [Find and file what you kept](#find-and-file-what-you-kept)
- [When the extension cannot reach KastenFlow](#when-the-extension-cannot-reach-kastenflow)

## Paste an address

Paste a web address, and nothing else, into the note box on Home or in the Inbox and press
`Enter`. KastenFlow keeps the page's article as a note in the Inbox. The address of a PDF
fetches the PDF and opens it. If the site does not hand the page over, the link is kept instead.

## Set up the browser extension

The extension works in Chrome and Edge and talks only to KastenFlow on this computer. There is no
store listing yet, so you put it in once by hand.

1. In KastenFlow, open Settings → Browser and turn on **Let the browser extension reach
   KastenFlow**.
2. Choose **Show extension folder** there. KastenFlow keeps the files in it up to date.
3. In the browser, open `chrome://extensions` (in Edge `edge://extensions`), turn on **Developer
   mode**, choose **Load unpacked** and pick that folder. Pin the extension, so its button is
   always there.
4. Back in KastenFlow, choose **Pair**. A code of eight letters and digits appears.
5. Click the extension's button, press **Pair** and type the code. It works once, for two minutes
   and five tries.

The extension can add things and nothing else: it cannot read a note, change one or delete one.
KastenFlow listens on `127.0.0.1`, this computer only, while it runs and the switch is on. Under
**Paired extensions** you can revoke one, and it never works again.

## Send from your browser

Press the extension's button. The small window asks what to send (the selection, the page or only
its link), where it goes (the Inbox, a project, or a quote in a page), and lets you add tags and a
**Note**: why you keep it, or a to-do. "Read again tomorrow #work" becomes a to-do with a day and
gives the tag. Then press **Send to KastenFlow**.

Quicker: right-click a page, a selection, a link or a picture and send it from the menu. It goes
where the last one went.

- **Picture of an area:** draw a box in the page, and a picture of it is kept with the page's
  title and address.
- **Keep this PDF** stands there when the tab shows a PDF. KastenFlow fetches it from its address.
  A PDF behind a sign-in cannot be fetched: download it and drop it on KastenFlow.
- **Save as paper** stands there when the page describes a paper. KastenFlow opens a form to check,
  and the work joins your [references](papers.md#add-a-paper).

A quote sent to a page is added with a link to its source, and nothing else in the page changes.
Each thing you send is one change that **Undo** takes back.

A page you sent before is not sent again by accident: you are told when it was saved and can
**Save another snapshot**, a second note beside the first. The same page written another way
(`http` or `https`, with or without `www.`, with tracking at the end) counts as the same.

## Browse inside KastenFlow

KastenFlow has a browser that opens in a tab, beside a page if you like. It is off until you turn
on **Use the browser** in Settings → Browser; then **Open browser** in `Ctrl+K` opens one. Type an address or
something to search for. Its cookies and history are kept apart from
KastenFlow's, no page in it can reach your notes, and it opens only web pages.

- **Capture page** and **Capture selection** show what would be kept: a title you can change, the
  start of the text and where it goes. Nothing is written until you press **Save**.
- **Keep this PDF** and **Save as paper** do the same as in the extension.
- `Ctrl+T` opens another browser tab and `Ctrl+L` goes to the address box, also while a web page has
  the keyboard.
- **Open web links in**, in Settings → Browser, says whether links in your notes open here or in
  your usual browser, and `Shift`+click uses the other way. The search engine and your favourite sites are
  there too.
- Some sites, Google among them, may refuse to sign you in here. **Open in system browser**,
  beside the address, opens the page in your usual one.

The browser keeps up to four pages open at once and closes the one you used least recently. A tab
you have not looked at for ten minutes is put to sleep and loads again when you come back.

On macOS and Linux a page gets no camera, microphone, location or notifications, and your
clipboard only when you paste. On Windows the system asks you first and names the site.
**Clear browsing data** in Settings → Browser removes cookies, history and cached files. On a Mac it
needs macOS 14 or later: before that the browser's data is kept together with KastenFlow's own
settings.

## Find and file what you kept

Everything kept from the web is a note tagged `capture`. **Go to Captures** in the palette shows
them as a [table](databases.md) with the address, the site, the day, a status (New, Read, Filed)
and how far you have read (Unread, Reading, Finished). Its views are **All**, **By site**, **This
week** and **This project**.

- **File one** with **Move to…** in its menu. What waits in the Inbox comes up when you
  [sort it](day.md) too.
- **Show a project's captures in its page:** type `/database` there and pick **#capture in this
  project**.
- **Highlight in a kept page** as you do in a PDF: see
  [Highlight and comment](papers.md#highlight-and-comment).

## When the extension cannot reach KastenFlow

It says so, and you can go on sending. What you send waits in the browser and goes with your next
one, when you open the extension's window, or when the browser starts. Its button shows how many
wait, and each has **Remove**. Up to 20 things (4 MB together) wait; after that it says that
there is no room.

Usually KastenFlow is closed or the switch in Settings → Browser is off. If you changed the port
there, put the same one under **Advanced** in the extension. Before the extension sends anything,
KastenFlow has to show that it is the one it was paired with; until then every capture waits. If it says that it is not paired, pair
it again.
