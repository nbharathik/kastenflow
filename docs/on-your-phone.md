# Your notes on your phone

A small web page that shows your KastenFlow notes on your phone and catches new ones. It
reads them from your own private repository on GitHub. There is no other service in between,
and once your notes are on the phone they open without a connection too.

- [What you need](#what-you-need)
- [Make a token](#make-a-token)
- [Connect](#connect)
- [Put it on your Home Screen](#put-it-on-your-home-screen)
- [Write a quick note](#write-a-quick-note)
- [Read](#read)
- [What opens only on your computer](#what-opens-only-on-your-computer)
- [Your privacy](#your-privacy)
- [Sign out](#sign-out)
- [When something does not work](#when-something-does-not-work)

The page is at [nbharathik.github.io/kastenflow/app](https://nbharathik.github.io/kastenflow/app/).
To see it first, choose **Look around with sample notes** there. That needs no account.

## What you need

On your computer, turn on GitHub sync in KastenFlow under Settings → Backup and sync
([how](backup.md#set-it-up)). It keeps a copy of your notes
in a private repository of your own and brings in what you write on your phone.

A repository is a folder on GitHub. A private one is seen only by you and by people you invite.

## Make a token

The page needs a key to your notes. GitHub calls it a **token**: a long password that opens
only what you choose, and that you can take back at any time. You make it once.

1. Open the page on your phone and choose **Connect to GitHub**, then **Open GitHub's token
   page**. Sign in to GitHub if it asks. You can also find it by hand: your picture →
   **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate
   new token**.
2. **Token name:** any name you will know again, such as "Notes on my phone".
3. **Expiration:** how long it works. Three months to a year is sensible. After that you make a
   new one; your notes stay as they are.
4. **Repository access:** choose **Only select repositories** and pick the one with your notes.
   Nothing else on your account is opened by this token.
5. **Permissions:** under **Repository permissions**, set **Contents** to **Read and write**.
   Read shows your notes, and write adds new ones. GitHub adds **Metadata: Read-only** by
   itself. Leave the rest alone.
6. Choose **Generate token** at the bottom and copy the token. It starts with `github_pat_`.
   GitHub shows it only this once. If you lose it, make another.

If the repository belongs to an organisation, choose the organisation under **Resource owner**
first. It may have to allow the token.

## Connect

Go back to the page, paste the token and choose **Connect**. The page finds the repository
from the token and checks that it may read and write there. If the token opens several, it asks
which one holds your notes.

Your notes then arrive, the newest and most used first. You can read and write from the first
moment on. A few thousand notes take a minute or two, once; later visits fetch only what
changed.

A repository can hold several versions side by side, called **branches**. The page finds the one
your computer sends your notes to by itself, normally `main`. If you want another one, open
**Advanced** before you connect, or change it later in the page's Settings under
**Connection**. If it says that your computer has not sent any notes yet, let KastenFlow sync
once on your computer and try again.

## Put it on your Home Screen

It then opens like an app, full screen and without a connection.

- **iPhone and iPad:** in Safari, tap Share, then **Add to Home Screen**. Do this before you
  connect: an iPhone keeps the notes of the Home Screen app and those of Safari apart.
- **Android:** in Chrome, open the menu, then **Add to Home screen** or **Install app**.

On Android you can then share a link or a text from any app: tap Share and choose
KastenFlow. It waits above the note box under **Shared with you**: **Add** puts it into the box,
**Discard** removes it.

When there is a new version, the page says so at the top and waits for your tap.

## Write a quick note

The page opens on **Quick note** with the cursor in the box. Write, and tap **Save**.

- **Inbox** keeps it as a new note in your inbox. The first line becomes its title.
- **Journal today** keeps it as a line for today's journal.

Your computer takes them in the next time it syncs, by itself within a few minutes while
KastenFlow is open there. A journal line is added to the page of its day, below what is there,
and a note stays in your inbox.

Without a connection it says **Waiting to send**. The note is safe on your phone, also when you
close the page, and is sent once as soon as you open the page with a connection.

**Not sent** means that GitHub does not take this one note, for example because a password in
it looks like a secret to GitHub. Your other notes are sent all the same. Tap it to edit it,
copy its text or remove it.

The page only ever adds new notes. It never changes or deletes one that is there: you edit on
your computer.

## Read

- **Notes** has your inbox, recent notes, projects, library, folders and tags. PDFs and other
  files, chats and archived projects are at the bottom, out of the way.
- **Journal** has every day that has something on it.
- **Tasks** has your open to-dos: overdue, today, the next seven days, later, and without a day.
- **Search** looks through all your notes as you type, and finds slides, whiteboards, PDFs and
  other files by their names. `#tag` finds notes with a tag.

Pull a list down to look for what is new. Swipe back or use your phone's Back to return: lists
stay where they were. Make the text larger under Settings (the gear). In a wide window the list
stands beside the note.

Pages look as they do in KastenFlow: headings, lists, to-dos, tables, callouts, toggles, code,
formulas, footnotes, pictures from your vault, and pages shown inside others. Columns stand one
under the other when there is no room beside. A picture is fetched when you first see it, and
is then there without a connection.

## What opens only on your computer

- Slides are drawn as on your computer: swipe through them, or make one as large as the screen.
  Under them stand their words and your notes. The part that draws them (about 4 MB) is loaded the
  first time you open slides. You change them on your computer.
- Whiteboards, diagrams, LaTeX documents and
  smart pages are shown by name, in the library, the project or the folder they lie in. A LaTeX
  document lists its files, so a PDF kept with it can be saved to your phone.
- A table, board or calendar of a tag is shown as a list of its notes.
- PDFs and other files can be saved to your phone and opened there.
- Pictures from other websites are not loaded, because that would tell those websites what you
  read. You see their name instead.
- The trash, templates, the history of a note and your settings are not shown and not fetched.
  Only [your own maths commands](latex.md#your-own-maths-commands) are, for the formulas.

## Your privacy

- Your notes go from GitHub straight to your phone. The page has no server, no accounts and no
  statistics.
- The token stays on your phone, in the browser's storage for this page. It is sent to GitHub
  and to nobody else.
- Your notes are kept on the phone too, so that they open at once. Whoever can unlock your phone
  can read them, so use a screen lock, and do not connect on a device you share.
- Lost your phone? Open GitHub on any computer → **Settings → Developer settings → Personal
  access tokens**, and delete the token. The phone can then fetch and send nothing more.

## Sign out

Open Settings (the gear) → **Sign out and forget this device**. It deletes the token, the notes,
the pictures and the search index from the device. Notes on GitHub and on your computer stay.
The names of notes you opened may stay in your browser's history; clear it in the browser if you
like.

If something is still waiting to be sent, typed and not saved, or shared and not added, it says so
first: signing out would lose it. Connect to the internet and let it be sent, then sign out.

If it says that not everything could be deleted, close the other tabs with your notes and try
again.

If you do not need the token any more, delete it on GitHub as well.

## When something does not work

| What it says | What to do |
| --- | --- |
| GitHub no longer accepts your token | It ran out or was deleted. Make a new one and paste it under Settings → **Connection**. Your notes and what waits stay. |
| Your token may only read | On GitHub, open the token and set **Contents** to **Read and write**. |
| Your computer has not sent any notes yet | Turn on GitHub sync in KastenFlow's Settings on your computer, let it sync once, and try again. If the token opens another repository, name yours under **Advanced**. |
| GitHub does not find your notes | The page looks for the right branch by itself. If it finds none, check on GitHub that the repository is still there and that your token opens it, and on your computer that GitHub sync is on. What waits stays on your phone. |
| GitHub asks to wait a while | GitHub allows only so many requests in an hour. It goes on by itself at the time shown while the page is open; you can read what is there meanwhile, and what you save waits on your phone. |
| Not sent | GitHub does not take this one note. Tap it to edit, copy or remove it. |
| This browser does not let the page keep anything | You are in a private window, or the phone is full. Open the page in a normal window. |
