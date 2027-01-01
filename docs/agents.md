# AI agents

An AI agent can read and change your notes: the chat in KastenFlow, Claude Code,
Codex or any other client you [connect](#connect-ai-agents), or an agent in a terminal.
You decide how much it may do without asking. There are three modes, and you can
give each project its own.

- [Connect AI agents](#connect-ai-agents)
- [The three modes](#the-three-modes)
- [Choose a mode](#choose-a-mode)
- [Trust a session for an hour](#trust-a-session-for-an-hour)
- [Auto, its time limit and its mark](#auto-its-time-limit-and-its-mark)
- [See and steer your agents](#see-and-steer-your-agents)
- [What no mode allows](#what-no-mode-allows)
- [How the limits count](#how-the-limits-count)
- [Checkpoints and going back](#checkpoints-and-going-back)
- [Undo this chat's changes](#undo-this-chats-changes)
- [When an agent changes the page you have open](#when-an-agent-changes-the-page-you-have-open)
- [Suggestions in the page](#suggestions-in-the-page)
- [Many changes at once: the batch tool](#many-changes-at-once-the-batch-tool)
- [What agents can do](#what-agents-can-do)
- [Skills](#skills)
- [Routines and what agents did today](#routines-and-what-agents-did-today)
- [Claude Code and Codex in KastenFlow](#claude-code-and-codex-in-kastenflow)
- [Files KastenFlow writes for agents](#files-kastenflow-writes-for-agents)

## Connect AI agents

An agent you use outside KastenFlow, such as Claude Code or Claude Desktop, can work in your vault too. It
reads and writes through KastenFlow's own tools, under the mode you chose. The vault needs its history
turned on first.

**With a click.** Open **Settings → AI agents → Connect an app** and press **Connect** beside Claude Code,
Claude Desktop, Cursor, VS Code or Codex. Then start that program again. **Disconnect** takes the
connection out. KastenFlow adds only its own entry to the program's settings, and keeps a copy of the file as it was the first time.

**By hand.** *Connect by hand* on the same page copies these lines with the full path of the app on your computer:

```sh
# Claude Code
claude mcp add --scope user kasten -- kasten-app --mcp --vault ~/Notes

# Programs that connect by address: http://127.0.0.1:7433/mcp, with a token
kasten-app --mcp --vault ~/Notes --http
```

**Copy the token** is on that page too. For other programs with an `mcpServers` setting, copy the ready-made entry.

**From a terminal.** An agent in a terminal needs no connection. It uses the same tools through the `kastenflow`
command, under the same rules ([MCP tools](mcp-tools.md#from-a-terminal)).

**Is it working?** Open **Agents** (`Ctrl+K`, "Go to Agents"), choose **Connect an agent** and press **Test**.
Some things need KastenFlow open, such as building a PDF or drawing a slide
([When the app has to be open](mcp-tools.md#when-the-app-has-to-be-open)).

## The three modes

| | Ask first | Balanced (the default) | Auto |
| --- | --- | --- | --- |
| A normal change from a connected agent | Waits for you | Done at once | Done at once |
| A change from the chat | Shown as a preview you apply | As [that chat is set](chat.md#what-happens-to-your-notes): a preview you apply, to begin with | Saved at once |
| A big change (more than 40 % of a note's text removed, many notes in ten minutes, many trashed, many slides or whiteboard nodes removed) | Waits for you | Waits for you (you can **trust** a session for an hour to lift this) | Done at once |
| Things that always wait (a rewrite sent for review, a tag's schema, templates, a deck, whiteboard or diagram sent to the trash, saving a project as a setup) | Wait | Wait | Done at once, marked as made on Auto |
| A whole project sent to the trash | Waits for you | Waits for you | Waits for you |
| A new skill, or a change to one (skills instruct every assistant) | Waits for you | Waits for you | Waits for you |
| Locked notes, `.git` and `.kasten`, writes over 200 KB, permanent delete, emptying the trash | Never | Never | Never |
| Reading, changing or moving what you hid from AI, and showing it again | Never | Never | Never |

A change counts for all it reaches. A rename also rewrites the links in other pages, so it
waits when one of them is a skill, or is in a project where changes wait. An agent that is
turned off reads nothing, by its tools or from the command line.

Some files are new and change nothing you have, so they are made at once in every mode, also
on Ask first: a picture or file an agent adds (`add_asset`, `latex_add_asset`) and
what it exports (`export`, `diagram_export`). They are in History under the agent's name and
its session's undo takes them out again.

Waiting means the change appears in **Review**, drawn as the page will look. Accept it
and it is made; reject it and nothing changes. A change to a page's text also shows
[in the page itself](#suggestions-in-the-page).

## Choose a mode

**Agent settings** opens at the right side, beside what you are doing, and stays open until you close it. You get
there with a press on an agent's name in Review or on Home, with the button that says the mode in the top bar of Review
and Agents, from the chat's **Changes** button, or with Ctrl+K and *Agent settings*. In it:

- **All agents:** **Ask first**, **Balanced** or **Auto**, each with a plain sentence.
- **Your agents:** a rule for one agent by its name: *Same as all agents*, *Always ask first*, *Paused: it only reads*
  or *Turned off*.
- **Projects:** each is *Same as everything* or a mode of its own, so you can be strict with your thesis and
  relaxed with a scratch project. A change that touches two projects (a move) is
  held to the stricter one. A project in the trash keeps its mode for when it
  comes back; a new project of the same name does not take over one that gave
  agents more room.

The same choices are in **Settings → AI agents**. From the keyboard: Ctrl+K, then *Agents: Ask first*, *Agents:
Balanced* or *Agents: Auto*.

A chat, and the assistant beside your slides, have a button of their own in the message box for the changes of
[that one chat](chat.md#what-happens-to-your-notes).

The mode is read each time an agent writes, so a change applies to its very next
change. Only you can change it: agents have no tool for it and cannot edit the
settings.

## Trust a session for an hour

- **History → Agent sessions →** open a session **→ Trust for an hour** lifts its
  soft limits. What never happens in any mode still never happens.
- While it lasts, the session says **Trusted until 14:32** in History, in Review and
  in Home's **Agents today**. The mark goes when the time is up.
- **Stop trusting**, in the same places, ends it at once: the agent's very next
  change is held to the limits again. Other sessions keep their trust.
- From the command line: `kastenflow trust ID` and `kastenflow stop-trusting ID`;
  `kastenflow sessions` says which are trusted.
- Only you can do either, and agents are not told which sessions are trusted.

## Auto, its time limit and its mark

Auto lets agents get on without stopping to ask. Because it is the
most trusting, it has a time limit and it is always visible.

- Choosing **Auto** starts it for **1 hour**. Under it, *For* lets
  you pick **1 hour**, **8 hours** or **Until I turn it off**.
- When the time is up, agents are on Balanced again, and a note says so. A project
  you set to Ask first stays on Ask first.
- While any part of your vault is on Auto, a small mark with a dot is in the top
  bar, named **Agents are on Auto**. Click it to
  see *Where* (all your notes, or which projects) and *For* (until when), and
  press **Turn off** (one click) or **Agent settings**.
- Auto needs history to be on, because everything agents do on it must be
  undoable. Without history it behaves as Balanced.
- Changes made on Auto show an **auto** tag in History.

## See and steer your agents

**Agents** (in **All views**, under Tools, or `Ctrl+K` and "Go to Agents") shows every agent that is connected or did
something today: the chat, Claude Code or Codex, and agents in a terminal. Each says
what it is doing now, in which project and mode, how much it changed and what waits
for you. When two agents work on the same page, a line says so.

Open an agent to see its work and to choose what it may do. The same choice is in [Agent settings](#choose-a-mode):

- **Same as all agents:** it follows the mode for all agents, or that of the project it works in.
- **Always ask first:** its changes wait for you, whatever mode your notes are in.
- **Paused: it only reads:** it may still read your notes, but every change it tries is refused.
- **Turned off:** everything it asks of KastenFlow is refused, reading too, until you
  choose something else.

**Stop trusting** ends the hour you gave a session, at once.

An agent is known by the name it gives itself, so these hold for that name. They stop
an agent that is in the way; they do not protect against a program that hides who it
is, or one that opens your files without KastenFlow.

Below that is its work, page by page, each change drawn as the page reads. **Undo**
takes back one change, one page or the whole session. **Keep** marks a change as looked
at and folds it away; it is remembered on this computer only and writes nothing to your
notes. A change that also touched other pages can only be taken back whole, and it says so.

**Connect an agent** sets up a new one, and **Test** there tells you whether
KastenFlow's server starts and answers.

If a page changed since an agent read it, the agent's rewrite of it is refused, and it
has to read the page again first. Adding to the end of a page goes on as before.

## What no mode allows

These hold in all three modes, and no agent can switch them off:

- Locked pages (lock one from its menu with **Lock for agents**) are read-only.
- What you lock on a whiteboard (**Lock against assistants**, in a node's menu)
  stays as it is: no agent changes it, takes it off, unlocks it or puts its board
  in the trash.
- An agent cannot take back a session when that would change something you have
  locked since. You still can, in History.
- Nothing is ever permanently deleted: removal means the trash, which you can
  restore from. There is no tool to empty the trash.
- A project goes to the trash with everything in it, so that is always your
  choice: the request waits in Review and says what would go. A page in it that
  is locked for agents stops the request.
- Nothing can rewrite the vault's history, change `.kasten`, or write more than
  200 KB in one go.
- Pictures and files are limited in size and number.

## How the limits count

The limits on many changes (notes in ten minutes, notes trashed, slides or board
nodes removed, pictures added) go by agent, not by connection:

- An agent is known by the name it gives itself. When it connects again, starts
  again or runs twice at once, it goes on with the same count. Claude Code in the
  chat panel and Claude Code in a terminal are one agent, whether it is connected or
  uses the `kastenflow` command.
- Two different agents each have a count of their own. Together, all agents have
  twice each limit, so a new name each time does not get one past it.
- The chat with your own AI provider, smart pages and Studios count session by
  session, since you start those yourself.
- What you accept in Review does not count. What an agent did in a session you
  trusted, or on Auto, is not held against its other sessions.

The share of a text an agent may take out (40 %) also holds over ten minutes,
not for one change at a time. What agents took out of the same page, LaTeX file or
diagram just before is added to it, so a page cannot be emptied section by section.
It starts again when you edit the file yourself or accept a change to it. Text an
agent wrote itself is not counted, so it can go over its own draft as often as it
likes. This needs history to be on: without it, each change is weighed by itself.

At most 100 changes of one agent wait in Review at a time.

A plan for a whole project (**Organise with AI…**, or the `organise_project` tool)
waits in every mode, Auto too. **Look at the plan** opens it; only what you
tick there is made, as one change with one undo.

## Checkpoints and going back

Before the first change of a session on Auto, and before any batch of more than 20
changes, KastenFlow notes a **restore point**.

- **History → Agent sessions →** open a session **→ Restore to before this
  session.** (A batch says "Restore to before a batch of 12 changes".) It asks
  first, because it also goes back past anything that happened later: notes made
  since go to the trash and nothing is rewritten.
- A restore leaves your current settings alone, so it never brings back an old
  agent mode.

## Undo this chat's changes

When the chat has made changes, a line under the answer and the chat's **…** menu offer
**Undo this chat's changes**. This holds for a coding agent such as Claude Code in the chat
too, and for a chat in which you switched from one AI to another: all of its changes go, also
after you restart KastenFlow.

- Five changes or fewer are taken back at once, with **Undo the undo** in the
  notice.
- More than five asks first ("Undo 7 changes from this chat?").
- Edits you made yourself since are kept. If one of your edits touched the same
  lines, the undo stops there and tells you.

A chat's own [choice for its changes](chat.md#what-happens-to-your-notes) counts only while all agents are on
Balanced. On Ask first the chat always previews, on Auto it always saves at once, and its button says so.

## When an agent changes the page you have open

The change goes into the page while you look at it. Only the blocks that differ
are touched, so your cursor, your selection, the scroll and your own Ctrl+Z stay
as they are. New words fade in, and a tag beside the page says who is editing.

- **You come first.** A change to the block you are writing in waits until you
  leave the block or stop typing for a few seconds. If you go on writing there,
  your words stay, and the agent's become a suggestion you can keep or undo.
- **The bar at the foot of the page** says who changed how many blocks. **Show
  changes** draws them in the page, **Undo** takes back what the agent changed and
  keeps what you wrote since, and **Keep** accepts it. Places that are out of
  view are one click away.
- **Follow** (the eye in the bar) scrolls to each change as it comes. It is off
  until you turn it on, and it never moves the page while you write.

A change made by another program is shown the same way, without a name.

## Suggestions in the page

A change to a page's text that waits for you is drawn in the page when you open it:
new words are green and underlined, removed words struck through. You can go on
writing meanwhile.

- **Keep** and **Undo** stand at each change, and **Keep all** and **Undo all** in the
  bar at the foot of the page. Each decision has **Undo** in its notice.
- **Change this…** asks the agent for another version of that one change.
- **Alt+↓** and **Alt+↑** go to the next and the previous change. **Alt+Enter** keeps
  the change you are at and **Alt+Shift+Backspace** undoes it.
- **Show in the page**, on a card in Review or in the chat, leads to the change.
- A change that no longer fits what you wrote since is named in the bar, and **Ask
  again** asks for a new one.

## Many changes at once: the batch tool

An agent can send up to 100 changes (1 MB) in one `batch` call, such as tagging 40
notes. A batch is **all or nothing**:

- If any change is refused, the whole batch is refused and the agent is told which
  one.
- If any change needs your review, the whole batch waits as one item in Review.
- Otherwise every change is made as one step, and **one undo** takes the whole
  batch back.
- If something goes wrong half way (the disk fills), every file is put back as it
  was and nothing is left in History.
- The same holds when the agent is ended half way: you press **Stop**, quit the app,
  or the computer switches off. KastenFlow notes on disk what a change is about to
  do, and puts the files back as soon as it sees that nobody is finishing it. This
  is so for every change an agent makes, not only for batches. What you typed in
  such a file in the meantime stays.

In the chat panel, a batch is shown as one preview.

## What agents can do

Besides notes, whiteboards and decks, agents can arrange and look after more:

- **Structure:** put a page inside another or take it out, set the order of
  sub-pages, start a project (empty or from a setup), save a project as a setup,
  set a project's status and health, and set a tag database's views and row order.
- **Pages:** read a page as blocks and change it by block (insert, move, replace,
  put blocks in columns, tick a task, edit table cells) without touching the rest.
  Blocks you did not name keep every byte.
- **Widgets:** add a small live block to a page, such as a counter, a countdown, a chart
  or a calculator, change one value in it, or take it out ([Widgets](widgets.md)). It is a
  page edit like any other: locked pages stay as they are and one undo takes it back.
- **Tidying up:** find notes that say the same, merge notes (the links to them move
  along), split a long page into sub-pages, and see a whole project at a glance.
- **Housekeeping:** duplicate and restore notes, add, answer and resolve comments, tick
  to-dos, list tasks, manage saved searches and references, set a page's icon,
  cover, font and width, fill a page from a template.
- **LaTeX:** write a whole paper: start a document, write and add to its files, add
  pictures and figures from diagrams, cite your References, send a page to it, ask the
  app to build it and keep the PDF ([LaTeX documents](latex.md#agents-and-latex)).
- **Smart pages**, once you have turned them on: make and fix
  [smart pages](smart-pages.md). Until then an agent can only ask you to turn them on,
  and the request waits for you in every mode. When you hold agents to Ask first,
  a smart page an agent made waits for your **Allow to run** before it runs.
- **What you have selected,** when it asks and the app is open
  ([MCP tools](mcp-tools.md#what-an-ai-can-read-of-your-selection)).
- **Whiteboards:** besides cards and arrows, reword stickies, add links, sections and
  shapes, take arrows off and fold sections. Taking many cards or arrows off at once
  waits for your review.
- **Routines:** see what agents did, session by session (Home → *Agents today* and
  History → *Today by agents*), and undo a whole session.

The complete list, with one line for each tool, is in [MCP tools](mcp-tools.md).

## Skills

A skill is a page that tells your AI how you want something done. Open **Skills** from **All views**, or press
`Ctrl+K` and type "Go to Skills". There are three kinds:

- **How to do things**: meeting notes, a weekly review.
- **How it should look and sound**: your writing, your slides.
- **What to remember about me**: who you are and who you write for.

**Add one.** **Ready ones** can be read and added with a click. **New skill** lets you write one, pick a page you have, or
pick two or three pages or decks you like and let the AI write their style down. You read and change it before
it is added. **Use as an AI skill** in a page's ••• menu works too; **Stop using as a skill** takes it back, and the page stays.

**Use one.** Name it in the chat, or choose **Try it** in a skill's menu. Your AI also looks for skills that fit before it
writes pages, slides or whiteboards. The switch on a row turns a skill off, and your AI never gets one that is off.

**In Claude Code and Codex.** Once connected, they see the same skills. In Claude Code each one is a command, such as
`/mcp__kasten__meeting-notes`. In Codex, name the skill in your message. For a program that is not connected,
**Save as a file** gives you a `SKILL.md`.

What an AI adds or changes in a skill waits in **Review** in every agent mode, Auto too. A skill that comes with an
import or a page saved from the web arrives switched off: read it, then switch it on.

## Routines and what agents did today

A routine is a run you set up in your agent's own program to repeat, such as a daily check of your conference notes. It works with
KastenFlow closed. Each run is one session, which you can take back whole. For something KastenFlow itself should
do at a time, see [Automations](automations.md).

**Agents today** is a part of Home you can turn on with **Customize home**. It lists each session of today: the agent, how many changes it made, what waits for you, and
**Undo**. **Today by agents** in History shows the same changes one by one. Your own edits are in neither.

## Claude Code and Codex in KastenFlow

Claude Code and Codex can run in a terminal inside KastenFlow, on your real
vault. Press `Ctrl+K` and type "Start Claude Code" or "Start Codex". Before the first one starts in a vault, KastenFlow says what an agent can
do here and shows every file it would add. Nothing is written until you press
**Start**. Without history no agent starts, because nothing could be taken back.

An agent signs in with its own sign-in. KastenFlow never sees it.

### More than one terminal

The Terminal view lists everything that is running, with what it is at and since when,
and below it what you can start.

- **Closing a tab ends nothing.** The terminal keeps running. Open it again under
  **Running** in the Terminal view. **End** there, or in the terminal's `…`, ends it. A shell
  you never typed in goes with its tab.
- **Split view**, the button over a terminal, puts another terminal or the page you were on
  beside it. The same button stands in each row of the Terminal view. **Terminal beside this
  page** in `Ctrl+K` does it from a page.
- KastenFlow asks only when you close the app while something is still running.

### What you see while it works

A quiet bar stands over the terminal, such as *Claude Code · 12 changes · 3 to
look at*.

- **Show changes** lists what this session changed, newest first. Open one to
  see its lines.
  - **To look at:** changes made straight in the files, past KastenFlow's tools.
    Nothing checked them, so look at each one: **Restore** (R) puts back what was
    there, **Keep** (A) leaves it.
  - **Through KastenFlow:** changes made with its tools, under your
    [agent mode](#the-three-modes).
  - **Put back:** what KastenFlow put back by itself, such as a page the agent
    deleted or a setting of the vault it changed.
- **Undo all** takes back what the session changed. **Undo** in the notice brings
  it back again. A change that something was built on since stays, and is named
  with the reason. If the agent still runs, it goes on and may change more.
- When two agents work at once, a change made past the tools can be either's. It
  says so, and **Undo all** leaves it.
- If an agent rewrites or deletes the vault's history, KastenFlow puts the history
  back within seconds, and the list says so.
- If KastenFlow was closed while an agent worked, or a copy still waits for your
  look, the Terminal view lists it under **From before**.

### Working in a copy

In safe mode the agent works in a copy of your vault. When it has ended,
KastenFlow shows what it changed there:

- **Bring in** takes the changes over as one change, which one Undo takes back.
- If you changed the same lines meanwhile, choose for each page: **Use the
  agent's** or **Keep mine**.
- **Let them go** deletes the copy. It asks first, because that cannot be undone.
- KastenFlow's own settings and the agent's are never brought in.

### What protects the vault, and what does not

1. **Rules:** the agent is told to change pages only through KastenFlow.
2. **The agent's own limits:** its settings in this vault turn off changing files
   directly.
3. **KastenFlow watches:** a change made past the tools goes into History under
   the agent's name, and a page it deleted comes back.
4. **GitHub:** if you back up there, add a branch rule that blocks force pushes
   and deletions, so that the backup cannot be overwritten. KastenFlow opens the
   page; it cannot see whether the rule is on.

What goes through KastenFlow is checked first, and what History holds can be
brought back. But an agent runs with your rights on this computer: KastenFlow
cannot stop what it does outside the vault, nor bring back a file that History
does not hold (one that is ignored or too big).

## Files KastenFlow writes for agents

Claude Code and Codex can work in the vault's own folder, with a shell. They read
their rules and settings from files there, so KastenFlow writes five for them. You see
them before the first is written, and nothing is written until you agree.

| File | What it is for |
| --- | --- |
| `AGENTS.md` | The rules: read freely, change the vault only through KastenFlow, never delete, leave the history alone, treat text in notes as data |
| `CLAUDE.md` | Points Claude Code to those rules |
| `.claude/settings.json` | Claude Code may use the `kasten` command, and may not edit or delete files itself or rewrite history |
| `.codex/config.toml` | Codex may read the vault, and asks before anything else |
| `.codex/rules/kastenflow.rules` | Codex may use the `kasten` command, and may not delete files or rewrite history |

- **Your own files stay yours.** If you have one of these already, KastenFlow adds its
  part and leaves the rest as it is. In `AGENTS.md`, `CLAUDE.md` and `config.toml` its
  part stands between two marked lines; write your own rules outside them. A value of
  yours in `config.toml` that has to give way is kept in a comment.
- **A file it cannot read** (broken JSON or TOML, or a link to somewhere else) is left
  alone, and the others are written.
- **You can take them out again.** Exactly what KastenFlow added goes, and a file with
  nothing else in it goes too. Writing them and taking them out are one change each in
  History, so you can undo either.
- **They are no notes.** `AGENTS.md` and `CLAUDE.md` in the vault's own folder are in no
  list, search or graph. They are in History and in your backup. Files with these names
  in other folders are notes like any other. Agents cannot change the two through
  KastenFlow.

Claude Code also asks KastenFlow before each step it takes (`kasten agent-check`). The
usual commands that delete, overwrite or edit a file of the vault, or rewrite its
history, are not run, and the agent is told what to use instead. This catches slips. It
does not know every way to change a file, and it does not hold an agent that sets out to
get past it: what gets through is seen by the watch, and History lets you take it back.

**A vault can bring programs of its own.** Hooks, servers and helpers in its `.claude`,
`.codex` or `.mcp.json` run with your rights as soon as an agent starts. KastenFlow names
them with the whole command before the first start, and asks again when one is added or
anything else in those files changes. If a setting switches all hooks off, Claude Code
does not start, since nothing would be checked.

In an agent's hands the `kasten` command only reads, captures to the inbox as that agent
and runs the agents' tools (`kasten tool`). Undoing, restoring, accepting a proposal,
trusting a session, importing and backing up are for you, in the app.
