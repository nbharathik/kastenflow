# AI and the chat

AI in KastenFlow is optional, and you bring the model. It can answer questions about your notes, help you
write, and make pages, slides and whiteboards. What it changes waits for you, or can be undone.

- [Choose an AI](#choose-an-ai)
- [Open, fold and move the chat](#open-fold-and-move-the-chat)
- [Ask about a page](#ask-about-a-page)
- [Ask about the text you selected](#ask-about-the-text-you-selected)
- [Write with AI in a page](#write-with-ai-in-a-page)
- [Attach text, pictures and files](#attach-text-pictures-and-files)
- [What happens to your notes](#what-happens-to-your-notes)
- [Hide something from AI](#hide-something-from-ai)
- [Long jobs](#long-jobs)
- [Your chats and the archive](#your-chats-and-the-archive)
- [When you switch pages](#when-you-switch-pages)
- [Several chats at once](#several-chats-at-once)
- [Your own actions](#your-own-actions)
- [When something goes wrong](#when-something-goes-wrong)
- [The chat's settings](#the-chats-settings)

![The chat over a page, with the page as a chip above the message box](screenshots/chat-over-page.webp)

## Choose an AI

Open the chat. When no AI is set up, it looks for one on this computer: Ollama or LM Studio when it is running,
Claude Code or OpenCode when it is installed. Press **Use this** beside the one you want.

Or open Settings → AI:

- **Add an AI** takes a service (Anthropic, OpenAI, OpenRouter, Ollama, LM Studio, vLLM or another server),
  its key and a model. **Get a key** opens the page where the key is made. A program on this computer needs none.
  Keys go to your system's keychain, never into the vault.
- **Continue with ChatGPT** uses your ChatGPT plan instead of a key. You sign in through your browser, and what you
  do counts against the plan. Making pictures and some tools are not available this way. **Sign out** forgets the sign-in on this computer.
- **Test** sends a small question and says what came back.

Your notes stay in your folder. What a question needs goes to the AI you chose, and only there.

The model's name in the message box opens a panel where you change the model for this chat. **Generation settings** there
shows what the model takes, such as reasoning effort or the longest answer. A model that cannot use tools can still
answer from what you attach, but it cannot change your notes, and the panel says so.

Claude Code and OpenCode answer with the program on your computer and your own account. When one of them wants to do
something outside your notes, such as running a command, a card in the chat says what: **Allow**, **Allow for this chat**
or **Deny**. With **Allow for this chat** exactly the same thing is not asked again in that chat until you close
KastenFlow. For running Claude Code or Codex in a terminal, see
[AI agents](agents.md#claude-code-and-codex-in-kastenflow).

## Open, fold and move the chat

The window has two chats. Each has a conversation of its own, and both can be open at once.

| | Mini chat | Main chat |
| --- | --- | --- |
| Opens with | The round button at the lower right | The chat button at the top right, which is always there |
| Where it is | A small window over the page; the page does not move | A column beside the page |
| Good for | A quick question | Longer work |

You can go on writing in the page or go to another one. A chat keeps the words you have not sent, and goes on with its
answer when you put it away.

- Press a chat's button again to put it away.
- `Ctrl+Shift+A` (`Cmd+Shift+A` on a Mac) opens the chat you used last, with the cursor in its box. Pressed in the box, it
  folds that chat. You can start typing at once, also while the chat is still opening.
- **Open at the side** moves a conversation from the mini chat to the main chat. **Open as the mini chat**, in the main
  chat's ••• menu, moves it back. **Open in the Chat view** shows it in a tab of its own.
- `Esc` stops an answer that is being written; the next `Esc` folds the mini chat.
- Drag the mini chat by its top to another corner, or choose **Move to the left** or **Move to the top** in its ••• menu.
  Drag an edge of either chat to change its size.
- A button shows a dot while an answer is written, and a number when chats have finished or need you. The round button
  speaks for the mini chat, and the one at the top for all others.

In a narrow window the main chat opens over the page, one of the two is open at a time, and `Esc` closes either.

In a deck, the deck's own assistant takes the round button's place: press **Assistant** at the top right. It knows the slide
you are on.

## Ask about a page

A new chat reads the page you are on. The chip above the message box names it, and follows you as you go to another page.
Pin the chip to keep it, or remove it to ask without the page.

Add more with **+**: another page, a whiteboard, a diagram, or every open page. Typing `@` or `[[` in the box finds pages too,
and also decks and days. The chips show what goes with your question.

Type `/` for things the chat can do, such as **Outline**, **Extract action items** or **Draw a diagram**, and for
[your skills](agents.md#skills).

**Ask AI about this page** in a page's ••• menu starts a chat about it, in the chat you used last. **AI panel beside this
page** in the same menu opens a chat that belongs to that page alone, so two open pages can each have their own.

Under an answer you can **Copy** it or **Try again**. Its **More** menu has **Insert in page** and **Pin as card**, which keeps the answer as a card.
**Edit and resend** changes a question you sent. When an answer links to a page that is not in your notes, or that was
not opened for it, a line under the answer names the page.

In the PDF reader, **Ask AI about these pages…** sends up to 10 pages that you choose.

## Ask about the text you selected

Select some words in a page, a PDF, a slide's text box or a LaTeX document. A chip with their first words appears
above the message box. Ask your question and it is sent with those words, so "tighten this" means what you
selected. Sending drops the chip.

- The chip stays after you click elsewhere. A new selection replaces it.
- To keep a selection while you select something else, choose **Add to chat** on the selection toolbar or
  the right-click menu, or press `Ctrl+Alt+L` (`Cmd+Alt+L` on a Mac). A chat holds up to five kept pieces.

If you would rather decide yourself, set **Selected text** in Settings → AI to *Only with “Add to chat”* or *Never*.

## Write with AI in a page

Select text and choose **Ask AI** in the toolbar: **Make it shorter**, **Make it clearer**, **Fix spelling and grammar**,
**Turn into a list**, **Translate to…**, **Find related notes**, one of your actions or skills, or a question of your own.
The answer comes in the chat with **Replace**, **Insert below** and **Copy**. Nothing enters the page until you take it, and
`Ctrl+Z` takes it back. If the text has changed since you asked, nothing is replaced and you are told so.

**Explain** in the same toolbar says in the chat what the words mean. The chat has the page to read as well; take the page's
chip away to send the selected words alone.

With nothing selected, type `/` and pick **Ask AI…**, **Continue writing**, **Summarize page** or one of the actions.
**Insert** under the answer puts it where the cursor was.

## Attach text, pictures and files

Paste into the message box, drop a file on it, or choose **+ → Attach a file…**. At most five go with one message.

| What | How it is read |
| --- | --- |
| Text and code files | Up to 1 MB, cut at 200,000 characters |
| Pictures (PNG, JPEG, GIF, WebP) | Made smaller when over 2048 pixels or 5 MB |
| PDF | Its text, the first 10 pages and at most 30,000 characters |

A long paste becomes a chip instead of filling the box; **Insert as text instead** puts it back. A scanned PDF has no
text, so attach its pages as pictures. When a model cannot read pictures, the chip says so and none is sent.

## What happens to your notes

When a chat changes your notes, nothing is written yet. A bar above the message box says how many changes wait:

- **Review** shows each file before and after.
- **Apply** writes them all as one change.
- **Discard** throws them away. It asks first.

If a file changed in the meantime, KastenFlow joins both where it can. Where it cannot, nothing is written, and
**Recalculate** works the changes out again on the files as they are now. A rename, a move, the trash or a rewrite of
a whole note goes to **Review** as a proposal.

The button next to **+** in the message box says what happens to the changes of this chat, and a press on it lets you
choose. It is in every chat, also beside your slides:

| Choice | What it does |
| --- | --- |
| **Ask first** | Every change waits for you |
| **Balanced** | Small changes to the page or the deck you are on are saved; the rest waits |
| **Auto** | Changes are saved as the chat makes them |
| **Look only** | The chat reads your notes and changes nothing |

A new chat starts with what you chose last; **Look only** is always for one chat.

The [mode for all agents](agents.md#the-three-modes) comes first: while it is on *Ask first* or *Auto*, the first three
make no difference, and the button shows what holds. A coding agent such as Claude Code follows the mode for all agents;
for it you choose between that and **Look only**. **Undo this chat's changes** in the chat's ••• menu takes back all that was applied. Everything is in
History too, and pages you lock with **Lock for agents** are read-only to the AI.

## Hide something from AI

**Hide from AI**, in the menu of a page, a project, a deck, a whiteboard or a
diagram, keeps it from every AI in KastenFlow: the chat, the AI actions,
suggestions by meaning, and agents that connect over MCP. A small mark beside
the title says so.

- **What is inside goes with it.** A page hides its sub-pages, and a project
  everything in it. The nearest choice wins, so you can show one page of a
  hidden project with **Show to AI**.
- **For an AI it is not there.** It is in no search, list, backlink, history or
  digest. A page that links to it shows an AI only *hidden page 1* in the link's
  place. When the AI writes that page back, your link is put back as it was.
- **An agent cannot change it, move it or show it again.** Only you can, in any
  mode, and trusting a session does not lift it.
- **For you nothing changes.** You find, link and open it as ever.
- **What it does not do.** It holds for what goes through KastenFlow. The files
  stay ordinary files on your disk, so a program you let read the folder itself
  (a coding assistant started inside it, say) can read them. It takes back
  nothing an AI service was sent before you hid the page. Words you copied into
  another page are that page's words, and a picture made of a slide shows what
  is on the slide.

### See what went out

**What the AI saw**, in the chat's ••• menu, lists the pages and pieces that were sent in that chat, and to
which service. The list is made from the chat itself, on your computer. In an older chat it may not be complete.

## Long jobs

For a job with many parts the chat keeps a short plan above its answer and ticks it off. You can send another message
while it works: it is read at the next step. **Stop** ends the work.

One answer may take 80 steps, 250 tool calls and 30 minutes. At a limit the chat pauses and says why; **Continue** lets it go on, and
nothing is lost. Change the numbers in Settings → AI → *Limits of one answer*.

When a conversation outgrows what the model can read, older steps are replaced by a short summary, and the chat tells you.

A chat goes on working when you fold it, go to another view or close the window to the tray. Quitting KastenFlow stops it.
Such a chat is marked *Interrupted*: open it and press **Continue**.

## Your chats and the archive

Chats are saved on your computer. They are not part of your vault or its backup, and they hold what the chat read from
your notes. **Save as a note** in a chat's ••• menu keeps one in the vault.

- **New chat** starts a fresh one and keeps the old one.
- Press the chat's name at its top to see all of them. The search there looks at names and at what was said. Each chat can
  be renamed and pinned to the top.
- **Delete** moves a chat to *Archived*, and the notice has **Undo**. When the list grows past its size, the oldest
  ones move there too. **Archived** is at the end of the list; **Move back to the list** returns a chat.
- **Delete this chat…** in the menu of an archived chat, and **Delete archived chats…**, delete for good. Both ask first.
  A chat that is working, or has changes waiting for you, is left alone. What a chat changed in your notes stays.

The attachments of all chats share 200 MB. When that is full, delete old chats to make room.

## When you switch pages

**When I switch pages** in Settings → AI chooses what the chat does when you go to another page, deck or whiteboard:

- **Keep this chat and follow the page** (the default): the same chat goes on, and its chip changes to the new page.
- **Use that page’s chat:** each page keeps its own. If it has none, your first message there starts one.
- **Start a new chat** every time you switch.

With both chats open, the last two change the chat you used last, and the other one stays as it is.

You can also tie a chat by hand: **Tie to this page** in the chat's ••• menu, and **Untie from** to undo it. The tie
follows the page when you rename or move it.

## Several chats at once

Chats keep working while you are somewhere else, three at a time unless you change **Agents working at once**. A chat that
has to wait says "Waiting for another chat to finish"; **Stop** takes it out of the line. While any chat is busy, the
**Running chats** button at the top right lists them, and a click takes you to one.

## Your own actions

When a question worked well, rest the mouse on it in the chat and press **Save as action**. Give it a name, select any words that
change each time and choose **Make a field**. The action is then behind `/` in the chat and in a page, and under **Ask AI**
for selected text. One with fields asks for them first.

Actions are short Markdown files. To change one or write one by hand, put a file in the vault's `templates/ai/` folder. One
named like a built-in, such as `Compare sources.md`, replaces it. Agents can only propose changes to these files.

## When something goes wrong

The chat says what happened and offers what helps, such as **Open Settings** for a key that was not accepted. A dropped
connection or a busy server is tried again by itself, up to four times.

If it keeps failing:

1. Press **Test** beside the provider in Settings → AI. It names what failed.
2. If the ChatGPT row offers **Sign in again**, use it. If the browser says the sign-in could not be verified, check the
   computer's date and time.
3. Open Settings → Advanced → **Connection report**. It lists the last requests and how each ended. It holds no keys, prompts
   or answers, so you can use **Copy report** and send it to somebody who helps you.

If you see "Couldn’t reopen this chat", choose **Retry** or **Start a new one**.

## The chat's settings

These are in Settings → AI.

| Setting | Choices | Default |
| --- | --- | --- |
| Show the AI button | On, Off (no mini chat; the main chat stays at the top right) | On |
| Selected text | Add automatically, Only with “Add to chat”, Never | Add automatically |
| When I switch pages | Keep this chat and follow the page, Use that page’s chat, Start a new chat | Keep this chat |
| Live blocks in answers | Automatic, Fewer (only when you ask), Off | Automatic |
| Chats in the list | 10 to 200 | 30 |
| Agents working at once | 1 to 8 | 3 |

**Links from the assistant open**, in Settings → Slides and whiteboards, says where a link in a deck's assistant opens:
**Beside the deck** (the default), **In a new tab** or **In the deck’s tab**.
