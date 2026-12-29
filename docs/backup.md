# GitHub sync and backup

Keep your notes in a private GitHub repository of your own, so a lost or broken computer never
loses them, and your other computers and your phone have them too. The repository holds your notes
and their whole history. KastenFlow sends your changes soon after you pause, and brings in what
your other computers and your phone sent, by itself.

- [Set it up](#set-it-up)
- [See how it is doing](#see-how-it-is-doing)
- [Use your notes on another computer](#use-your-notes-on-another-computer)
- [When two computers changed the same page](#when-two-computers-changed-the-same-page)
- [Keep backup files, or use another host](#keep-backup-files-or-use-another-host)
- [Go back to an earlier day](#go-back-to-an-earlier-day)
- [What is not in the backup](#what-is-not-in-the-backup)
- [Change when it happens](#change-when-it-happens)
- [When something is wrong](#when-something-is-wrong)

## Set it up

Open Settings → Backup and sync and choose **Set up GitHub sync**. The same setup opens from **Set
up backup** in the palette and on Home.

1. **Where.** Choose **GitHub**, or GitHub and a folder together.
2. **Sign in.** KastenFlow shows a short code, copies it and opens GitHub's page in your browser.
   Confirm there and the setup goes on by itself. If the code runs out, press **Get a new code**.
3. **A private repository.** Choose **Create private repo**, or pick one of yours from the list.
   Then the first sync runs.

You can close the setup with `Escape` and go on later where you left it.

**Other ways to sign in** takes a token, or uses the GitHub command line (`gh`) if it is signed in
on this computer. For a token, KastenFlow opens GitHub's page with the name and the permission
filled in, and checks the token before it is saved. Your sign-in is kept in your system's keychain
and is sent only to GitHub. If there is no keychain, it lasts until you close KastenFlow, which says
so.

A repository that already holds this vault's history is joined, and what is there is brought in
first. One that holds something else is never written to.

## See how it is doing

Click the vault's name at the foot of the sidebar. The first line of its menu says how the sync
stands. Beside the name itself you see it only while there is no backup, a sync is running or
something is wrong.

| It says | What it means |
| --- | --- |
| Up to date | This computer and the repository hold the same. |
| 3 changes waiting | They go with the next sync, by themselves. |
| Syncing | It is happening now. |
| Offline, will sync later | GitHub cannot be reached. Everything is safe here and goes later. |
| Needs attention | Something only you can decide or put right, with a button for it. |
| Sync is off | Your notes are on this computer only. **Set up sync** starts the setup. |

Choose the line for the details, **Sync now** and **Open on GitHub**. The tray menu has **Back up
now** and **Get latest**.

## Use your notes on another computer

1. On the new computer, choose **Restore from a backup…** where you open a vault.
2. Sign in to GitHub and pick your repository. KastenFlow's own backups are listed first.
3. Choose where the vault goes. The folder must be empty.

Your notes come back with every page and the whole history, and the new computer syncs from then
on. Your favourites, pins and tab sets come along; saved chats and app settings do not.

Both computers now stay the same by themselves. Changes go out about 30 seconds after you pause.
KastenFlow looks for changes from elsewhere when it starts, every 5 minutes, and when the internet is
back. Different lines of one page, and different properties, simply go together. A notice says
what came in, with **See changes**.

Settings that let agents do more, such as Autonomous mode, wait on every other computer until you
allow them there: **Settings → AI agents** says what they would change. Stricter ones hold at once.

What you write [on your phone](on-your-phone.md) comes in the same way: notes to your Inbox, journal
lines to the page of their day. **Undo** in the notice moves those lines to your Inbox instead.

## When two computers changed the same page

When both changed the **same lines**, KastenFlow does not guess. Your page stays as it is on this
computer, and the other version is kept beside it. The page says **Changed on two computers**. Press
**Choose** to see both side by side, and take for each place **Keep mine**, **Keep theirs** or
**Keep both**.

What you did not take goes to the trash, and **Undo** brings the choice back. There is no hurry:
until you choose, both are there, on every computer. For a whiteboard, a deck or a picture you
choose one of the two, or keep both as files of their own.

**Settle pages changed on two computers** in the palette goes through all that wait. Second copies
that OneDrive, Dropbox, Nextcloud or Syncthing left are listed in Settings → Privacy and safety →
**Vault health**, where **Compare** shows both.

## Keep backup files, or use another host

Both are in Settings → Backup and sync. Backup files work beside GitHub or on their own; another git
host takes the place of GitHub.

- **Backup files:** choose a folder, such as one that Dropbox, Google Drive or OneDrive keeps, or a
  disk. Once a day KastenFlow writes the whole vault with its history to one file there and keeps the
  newest seven. Backup files are not encrypted, so choose a folder only you can read.
  **Plain files beside them** in Settings also writes a ZIP of the notes, pictures and boards that
  opens on any computer without KastenFlow. The newest three are kept.
- **Back up to another git host:** give the address of an empty private repository, such as one on
  GitLab, Gitea or your own server, with a token, or an SSH address that uses the keys of this
  computer. The token is checked, kept in your system's keychain and sent only to that host.

**Restore from a backup…** takes a git address or a backup file too.

A vault that somebody shares with you may name a repository of its own. Nothing is sent there from
your computer until you choose **Sync there**.

## Go back to an earlier day

- **One page:** open **Page history** in the palette and restore a version.
- **One project:** choose **Take back to a day…** in its menu and pick a day. You see first what would
  change; the rest of the vault stays as it is, and **Undo** reverses it.
- **The whole vault:** in **History**, choose **Restore everything to this point**. Files made since
  then go to the trash, and **Undo** reverses it.
- **Something you deleted:** it is in **Trash**. **Empty trash** removes files from the folder for
  good, only when you ask and never through an agent. What was in them stays in the vault's history.
  A file the history does not hold, such as one your `.gitignore` names, stays in the trash.

## What is not in the backup

- **Saved chats and app settings** stay on each computer. To keep a chat, save it as a note.
- **Your keys and tokens** are in the system's keychain.
- **Files over 100 MB**, because GitHub does not take them. They go on working on your computer, and
  Settings → Backup and sync lists them. To back one up, make it smaller.
- **Files that cannot be read**, for instance because another program holds them. They are named and
  tried again every ten minutes.

The history goes along, so a note you deleted long ago is still in the repository. Keep the
repository private.

## Change when it happens

In Settings → Backup and sync:

- **When to back up:** **As I work** (about 30 seconds after a pause, and at least once an hour),
  **Every hour**, or **Only when I close or by hand**.
- **Changes from other computers:** **Automatically**, **Ask me** or **Only by hand**, and how many
  minutes lie between looks.
- **Backup files to keep:** seven, or any number from 3 to 60.
- **Try the backup** restores it into a temporary folder, compares every file with your vault and
  deletes the folder again. KastenFlow does this by itself once a month while you do nothing, never
  on battery or on a line you pay for by use. **Vault health** says how it went.
- **How safe it is** says who can read the repository, whether GitHub protects it against being
  rewritten, when it was last checked and which files are left out.

## When something is wrong

Nothing is ever forced, and your notes stay safe on this computer meanwhile. The line in the
vault's menu says what happened.

| What happened | What to do |
| --- | --- |
| GitHub could not be reached | Nothing: it is tried again by itself. **Try again** does it at once. |
| GitHub no longer takes the sign-in | Choose **Sign in again**, or paste a new token. |
| GitHub shows no such repository | It was renamed or deleted, or the token does not cover it. Choose it again with **Change…** in Settings → Backup and sync, or sign in again. |
| The backup has changes from another computer | Nothing: they are brought in and yours go after them. |
| The history holds a file over 100 MB | GitHub does not take that history. Use another git host, or backup files. |

### The repository became public

KastenFlow checks this when you link the repository, after you open the vault, once a day and before
each **Back up now** and **Get latest**. If it finds the repository public, nothing is sent until you
decide: **Make it private**, or **I want a public backup**.

### The copy on GitHub was changed

KastenFlow never rewrites the history on GitHub. If the copy there no longer holds what was sent
before, for example because someone reset it, it stops and lets you choose: **Save my full
history as a copy there**, or **Carry on with the backup as it is now**.

### You moved or renamed the vault's folder

KastenFlow knows the vault again and asks once: **Go on as before** keeps the same backup, **No, leave
it off** starts without one. Your tabs, favourites, pins, words not saved yet and saved chats come
along to the new place either way. A copy of a vault starts without a backup.

### If a vault's `.git` folder can start programs

A vault you got from somebody can bring a `.git` folder whose settings or hooks
start programs, or have git read files on another computer. KastenFlow looks at
that folder before git does. When it finds such things and you have not allowed
them on this computer, your pages open as always, and the history waits for your
answer. Settings → Vault health names what was found and offers two ways:

- **Open without these settings** takes them out and goes on with the history.
  Nothing is deleted: what was there stays in the `.git` folder with `.before`
  after its name.
- **Trust this folder** leaves everything as it is. Choose it when you set this up
  yourself, for example Git LFS or your own hooks. The answer stays on this
  computer, and you are asked again when these settings change.

Vaults you used before this version are trusted as they are. On a computer without
the app, `kastenflow start-history --trust-git` gives the second answer.

### The history on this computer is damaged

The vault opens without it, and nothing is backed up until it is back. Settings → Privacy and safety
→ **Vault health** offers three ways:

- **Bring the history back from your backup** is the best: every version it holds is there at once,
  and what changed here since becomes the next entry.
- **Bring the history back from a backup file** does the same from a file.
- **Start a new history** keeps every page as it is now. If you have a backup, the new history is
  joined with it the next time it is reached, so the older versions come back.

The damaged history is never deleted. It moves to a folder in the vault whose name begins with
`.git-damaged-`.
