# Back up to GitHub

Back up your notes to a private GitHub repository of your own, so a lost or
broken computer never loses them. The backup holds your notes and their whole
history. It is not live sync: KastenFlow sends your changes a few minutes
after you make them and brings in changes from another computer when you ask
or when it is safe.

- [Set it up](#set-it-up)
- [Sign in](#sign-in)
- [See how the backup is doing](#see-how-the-backup-is-doing)
- [When a backup does not go through](#when-a-backup-does-not-go-through)
- [Use your notes on another computer](#use-your-notes-on-another-computer)
- [If you move or rename the vault's folder](#if-you-move-or-rename-the-vaults-folder)
- [If the history on this computer is damaged](#if-the-history-on-this-computer-is-damaged)
- [What is not in the backup](#what-is-not-in-the-backup)
- [Files over 100 MB](#files-over-100-mb)
- [If the repository becomes public](#if-the-repository-becomes-public)
- [If the copy on GitHub was changed](#if-the-copy-on-github-was-changed)
- [Settings → Backup and sync](#settings--backup-and-sync)

## Set it up

You can start from any of these:

- the vault's name at the foot of the sidebar, then **Backup off** and **Set up
  backup** (with the status bar on, **Backup off** stands there too);
- the **Keep your notes safe** notice that appears after you create a vault, the
  card on Home while backup is off (**Not now** hides it for a week), or the
  line "History is on this computer only" in History (**Back it up**);
- **Set up backup** in the command palette (Ctrl+K) or in Settings → Backup and sync.

The setup is one panel, in three steps:

1. **Where.** Choose the **GitHub** card. The same panel also offers another
   Git host and a folder (a backup file in a folder such as Dropbox or a disk).
2. **Sign in.** See [Sign in](#sign-in). If you are already signed in, this step
   is skipped.
3. **A private repository.** Choose **Create private repo** (its name is filled in
   and checked for you), or pick one of your own private repositories from the
   list. The list shows repositories that earlier KastenFlow backups made first,
   and you can search it.

Then the first backup runs, with a bar that shows how many changes are left
and how many megabytes. When it finishes, the panel says so and you are done.
If it does not go through, the panel says why and **Try again** sends it again;
the repository it made is kept and used. You can close the panel at any time
with Escape: your place is kept and the setup starts again where you left it.

A repository you pick is looked at first. An empty one is used at once. One
that already holds this vault's history is joined, and **Get latest** runs
before anything is sent. One that holds something else is never written to:
the panel says so and offers **Restore** (to open it as a vault in an empty
folder) or **Pick another**.

## Sign in

Choose the way that suits you. All three end the same way.

- **Sign in with GitHub** (the usual way). KastenFlow shows a short code, copies
  it, and opens GitHub's sign-in page in your browser. Confirm there and the
  panel moves on by itself. If the code runs out, press **Get a new code**.
- **A token.** Choose the token option and KastenFlow opens GitHub's token page
  with the name and the permissions it needs already filled in. Paste the token
  back. It is checked (that you are signed in, that the repository is visible
  and that you may write to it) before it is saved.
- **The GitHub command line.** If `gh` is already signed in on this computer,
  one button uses it. The option only appears when `gh` is found.

Your token is kept in your system's keychain and is sent only to GitHub. If the
keychain is not available, KastenFlow keeps the sign-in until you close it and
says so. **Sign out** (Settings → Backup and sync) removes it from this computer and
gives you the link to revoke it on GitHub.

## See how the backup is doing

Click the vault's name at the foot of the sidebar: the first line of its menu
says how the backup stands, for example **Backed up 2 minutes ago**. The words
stand beside the name itself while there is no backup or something is wrong
with it. The status bar, when it is on, always shows them. Choose the line for
the details:

- how many changes are waiting, and whether the copy on GitHub was checked;
- a line if the backup is behind another computer's;
- warnings: the repository is public, the history was changed, backing up keeps
  failing, or some files were left out;
- buttons: **Back up now**, **Get latest**, **Open on GitHub**, **Backup settings**.

**Back up now** always answers with a notice: it is done, there was nothing to
do, or why it could not. The same commands are in the palette: *Back up now*,
*Get latest* and *Open backup on GitHub*. The tray menu has the first two; how a
backup from there went is said in the window, and in a notification while the
window is closed.

## When a backup does not go through

The notice, and the panel behind that line, say what
happened and what to do. Nothing is ever forced, and your notes stay safe on
this computer meanwhile.

| What happened | What to do |
| --- | --- |
| GitHub could not be reached | Nothing: KastenFlow tries again by itself. **Try again** does it at once. |
| GitHub no longer takes the sign-in (the token is wrong, was revoked or ran out) | Sign in again, or paste a new token, in Settings → Backup and sync. |
| GitHub shows no such repository (it was renamed or deleted, or the token does not cover it) | Choose it again, or sign in again, in Settings → Backup and sync. |
| The backup has changes from another computer | **Get latest**, then back up. Both computers' changes are kept. |
| A file in the vault's history is over 100 MB | See [Files over 100 MB](#files-over-100-mb). |
| The repository is public | See [If the repository becomes public](#if-the-repository-becomes-public). |

A page that could not be saved in the vault is named, because its last changes
cannot be in the backup either. **Get latest** waits until it is saved.

## Use your notes on another computer

1. On the new computer, choose **Restore from a backup** where you open a vault.
2. Choose **Sign in to open my backup from GitHub**. Your repositories are listed,
   KastenFlow backups first, with a search box.
3. Pick the repository and an **empty** folder to restore into.

Your notes come back with every page and the whole history, and the backup is
set up on the new computer too.

Afterwards, **Get latest** brings in changes made on the other computer. It never
overwrites. By default (Settings → Backup and sync → *Changes from other computers*) it
does this by itself every 15 minutes, but only when it is safe: nothing here is
waiting to be backed up, no open page has unsaved changes, and no merge is
needed. You see a notice, "Brought in 3 changes from another computer", with **See
changes**. If it is not safe, KastenFlow asks you once. If both computers
changed the same page, the other version is kept beside yours as a copy.
Settings → Vault health lists such copies, and the ones OneDrive, Dropbox,
Nextcloud and Syncthing leave: **Compare** shows both, and the one you do
not keep goes to the trash.

## If you move or rename the vault's folder

The backup is set for each vault on each computer. When you open a vault whose
folder was moved or renamed, KastenFlow knows it again and asks once: **Go on as
before** keeps the same repository and the same folder for backup files, **No,
leave it off** starts without a backup. A copy of a vault is not taken for the
vault itself: it starts without one.

## If the history on this computer is damaged

The vault opens without it, and nothing is backed up until it is back. Settings →
Vault health offers to bring the whole history back from your backup, or from a
backup file, or to start a new one. With a backup, bringing the history back from
it is the better way: every version it holds is there at once, and what changed
here since becomes the next entry. The damaged history is moved to
`.git-damaged-` and the time, in the vault's folder, and never deleted.

A backup you have goes on after a new history too. The next time it is reached,
the new history is joined with the one it holds, from the entry this computer
last sent. Its versions come back that way, nothing in it is replaced, and what
another computer sent since comes with Get latest. Only when this computer no
longer knows what it sent does the app ask for a new backup.

Sometimes only an older version is damaged, one the backup does not hold yet.
Then new versions are still kept on this computer, nothing is backed up, and
Vault health offers the same ways back.

## What is not in the backup

- **Saved chats and app settings.** They stay on each computer, in the app's own
  folder. Set them up again on a new computer.
- **Your keys and tokens.** API keys and the GitHub token live in the system
  keychain.
- **Files over 100 MB.** See below.
- **Files that cannot be read.** Another program may hold a file, or your account
  may not open it. The rest is backed up, the panel behind the status bar's
  backup item names the file and says why, and it is tried again every ten
  minutes.
- **Copies of a damaged history** (`.git-damaged-…`). They stay on this computer.

The weekly check names what is in no backup too.

Backup copies your notes' history too, so a note you deleted a long time ago is
still in the repository. Keep the repository private.

## Files over 100 MB

GitHub does not accept files over 100 MB. KastenFlow leaves such a file out of
the backup, keeps working with it normally on your computer, and lists it so you
can see what was skipped. The status line says how many files are left out;
**Show it** points to them. To back one up, make it smaller or keep it outside
the vault. The list is a small file in the vault, `.kasten/backup-skip.yaml`
([the format](vault-format.md)). A file between 50 and 100 MB is backed up, with
a warning that it is large.

A file that size which is in the vault's history already (another program put it
there) keeps the whole history out of GitHub, and the notice names it. Use
another Git host then, or backup files in a folder: both are in Settings →
Backup.

## If the repository becomes public

Your notes are private, so the backup must be too. KastenFlow checks the
repository when you link it, shortly after you open the vault, once a day, and
before each **Back up now** and **Get latest**, from the tray too. If it finds it
public, **backup pauses**: nothing is sent anywhere until you decide, also after a
restart without a connection. The line says **Backup paused**, and the panel
behind it and Settings → Backup and sync offer:

- **Make it private** (one click), or
- **I want a public backup** (it is remembered on this computer).

Linking a public repository is refused in the first place.

## If the copy on GitHub was changed

KastenFlow never rewrites the history on GitHub and never forces anything. If it
finds that the copy there no longer holds what it sent before (for example
someone reset it), it **stops backing up** rather than guess, and says so. You
can then:

- **Save this computer's full history to a safety branch** (a new branch named
  `kasten/recovered-` and today's date, with your whole history), or
- **Carry on with the backup as it is now.**

Where your GitHub plan allows it, KastenFlow also asks GitHub to protect the
repository against force pushes and deletion, and tells you plainly in
Settings → Backup and sync → How safe it is when your plan does not.

## Settings → Backup and sync

Everything in one place; each row has a plain sentence.

- **Set up backup**, the GitHub account (sign in, sign out) and the backup address.
- **When to back up:** *As I work* (a few minutes after changes), *Every hour*, or
  *Only when I close or by hand*.
- **Changes from other computers:** *Automatically when safe* (default), *Ask me*
  or *Only by hand*, and how many minutes between looks (0 turns looking off).
- **Backup files:** if you also write backup files to a folder, how many to keep
  (7 by default, from 3 to 60).
- **State of the backup:** whether the repository is private, whether it is protected, when
  that was last checked, which files are not backed up and how large the history
  is. A fact that is not known yet reads "Not checked yet".
- **What is not in the backup**, in words.

Other ways to back up (any Git host, or a backup file in a folder) and restoring a
point in time are in the [user guide](guide.md#backup-and-restore).
