# The chat panel

The chat panel is where you talk to the AI model you connected. With none
connected, it offers what is already on this computer, such as a running Ollama
or an installed Claude Code (see [AI in KastenFlow](guide.md#ai-in-kastenflow)).
It knows the page, deck, whiteboard,
diagram or LaTeX document you have open. This page covers how it picks up your
selected text, how chats are kept, what happens when you switch pages, how many
can work at once, and where links in its answers open.

- [Open, fold and move the chat](#open-fold-and-move-the-chat)
- [Ask about the text you selected](#ask-about-the-text-you-selected)
- [Your chats and the archive](#your-chats-and-the-archive)
- [When you switch pages](#when-you-switch-pages)
- [Several chats at once](#several-chats-at-once)
- [Links from the assistant](#links-from-the-assistant)
- [Settings → AI → Chat panel](#settings--ai--chat-panel)

## Open, fold and move the chat

The round button with the star at the lower right opens the chat over the page.
The page does not move, and you can go on writing in it or go to another one: the
chat stays, with the conversation, the words you have not sent and the answer that
is being written.

- **Ctrl+Shift+A** (Cmd+Shift+A on a Mac) opens the chat with the cursor in its
  box. Pressed in the box, it folds the chat. You can start typing at once, also
  while the chat is still opening; pressing the key again before it is there
  folds it, and your words wait for the next time.
- **Esc** stops an answer that is being written; the next Esc folds the chat. A
  folded chat goes on with its answer.
- **The button** shows a dot while an answer is written, and a number when chats
  have finished or need you.
- **Move and resize.** Drag the chat by its top to another corner, or choose **Move
  to the left** or **Move to the top** in its ••• menu, and drag its
  edges to change its size (the arrow keys work on an edge too). Both are
  remembered.
- **Open at the side** and **Open in the Chat view** at the top of the chat change
  where it stands and keep the conversation. In a narrow window the chat always opens over the page.
- The button moves up when a bar needs its corner, and is hidden while you present
  and in focus mode. In a deck, the deck's own assistant takes its place.

Settings → AI → Chat panel → *Show the AI button* takes the button away; the chat
then has a button at the top right. *Open the chat* chooses between over the page
and at the side.

## Ask about the text you selected

Select some words in a page, a PDF, a slide's text box or a LaTeX document. About
a quarter of a second later a chip appears above the message box: *Selection ·
“the first words…” · Page title*. Ask your question and it is sent with those
words, so "tighten this" means what you selected. Sending drops the chip.

- The chip stays after you click elsewhere, so you can ask more than one thing
  about the same words.
- A new selection replaces the automatic chip.
- To keep a selection while you select something else, choose **Add to chat**: it
  is on the selection toolbar, on the right-click menu of selected text, in the
  command palette and on **Ctrl+Alt+L** (Cmd+Alt+L on a Mac). A chat holds up to
  five kept snippets; it tells you when it is full.
- Each chip has a button to remove it.

If you would rather decide yourself, Settings → AI → Chat panel → *Selected text*
can be *Add automatically* (the default), *Only with “Add to chat”* or *Never*.

## Your chats and the archive

Chats are saved on your computer, one for each thing you worked on, and are not
part of your vault or its backup.

- **New chat** starts a fresh one and keeps the old one. In a deck's assistant tab
  too: the old chat is not lost.
- **All your chats** are one click away: press the chat's name at its top. The
  search there looks at the names and at what was said, also in archived chats.
  Each chat can be renamed, pinned to the top and saved as a note.
- **Delete** moves a chat to *Archived*, and the notice has **Undo**. Nothing is
  ever deleted for you by a timer: when the list grows past its size (30 chats by
  default) the oldest ones move to *Archived* too, which keeps them saved,
  searchable and reopenable.
- **Archived** is a fold at the end of the chat list. It shows how many there
  are, has its own search, and a click reopens a chat. **Move back to the list**
  returns one.
- **Delete this chat…** in the menu of an archived chat deletes that one, and
  **Delete archived chats…** deletes all of them. Both ask first, and only archived
  chats can be deleted: nothing else makes a chat go away. A chat that is working,
  or that has changes waiting for you, is left alone and you are told so. What the
  chat changed in your notes stays, with its history.
- If a chat cannot be reopened you see "Couldn’t reopen this chat" with **Retry**
  and **Start a new one**. You never get an empty chat in its place.

## When you switch pages

Settings → AI → Chat panel → *When I switch pages* chooses what the panel does when
you go to another page, deck or board:

- **Keep this chat and follow the page** (the default): the same chat goes on, and
  its page chip changes to the page you are on.
- **Use that page’s chat:** each page keeps its own chat. Going to a page opens the
  chat tied to it; if it has none, the first message you send there ties a new one.
- **Start a new chat** every time you switch.

A chat can also be tied by hand: the ••• menu at the top of the chat has **Tie to
this page** and **Untie from** the page it is tied to. A tie follows the page
when you rename or move it. Decks and their assistant tabs work the same way, and
a deck's chat is tied to the deck.

## Several chats at once

Chats keep working while you are somewhere else. Settings → AI → Chat panel →
*Agents working at once* (3 by default, from 1 to 8) says how many may run at the
same time. A chat that has to wait says "Waiting for another chat to finish", with
how many are in line, and the list marks it *Waiting*. **Stop** takes it out of the
line. A busy chat shows a dot where you can see it, and the **Running chats**
button lists them so you can jump to one.

## Links from the assistant

When the assistant in a deck's assistant tab gives you a link to a page, a slide
or a note, Settings → AI → Chat panel → *Links from the assistant open* chooses
where it opens: **Beside the deck** (the default, in the pane to its right), **In a
new tab**, or **In the deck’s tab**. Holding Ctrl, Shift or Alt on a link still
picks a tab, a stack or a split as everywhere else.

## Settings → AI → Chat panel

| Setting | Choices | Default |
| --- | --- | --- |
| Show the AI button | On, Off | On |
| Open the chat | Over the page, At the side | Over the page |
| Selected text | Add automatically, Only with “Add to chat”, Never | Add automatically |
| When I switch pages | Keep this chat and follow the page, Use that page’s chat, Start a new chat | Keep |
| Links from the assistant open | Beside the deck, In a new tab, In the deck’s tab | Beside the deck |
| Chats in the list | 10 to 200 | 30 |
| Agents working at once | 1 to 8 | 3 |

A number outside its range is refused with a sentence, and the old value stays.
The arrow beside a setting puts it back to its usual value.
