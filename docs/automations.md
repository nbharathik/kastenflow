# Automations

An automation is something KastenFlow does for you by itself: put your week on a page every Friday, move a note when you give it a tag, or ask an agent to propose homes for what is in the Inbox.

Open **Automations** from **All views**, or press `Ctrl+K` and type "Go to Automations". Its pin in **All views** keeps it in the sidebar.

## Make one

1. Choose **New automation**. Start from an example or from **Your own**.
2. Say when it starts: at a time, when something is captured, when a note gets a tag, or only when you press **Run now**.
3. Add steps: add or remove a tag, move the note, add a journal line, make a page from a template, fill in a report, or ask an agent. The sentence at the top always says what you have made, such as "Every Friday at 16:00: gather your week and propose a review page."
4. **Try it** shows what it would do now. It changes nothing and asks no agent.
5. Save, then turn it on. Before it is on you see when it runs next, about what it uses, and where its results go.

A line or a title may hold `{{date}}`, and `{{title}}` and `{{link}}` for the note that started it.

## Look at what came of it

A result waits until you look at it. The Inbox and Home say so in one line, and the automation's own page shows the changes. **Apply** writes them to your notes as one change; **Discard** throws them away. Notes that a run wants to move wait in Review instead.

Steps without an agent can also write at once: tick **Write without asking me**. What an agent writes always waits for you.

The last hundred runs, and every one that still waits, are in the history on the same page: when, why it began, what it used, and why it failed if it did. A run that was written can be undone there.

## When it runs

- Only while KastenFlow is open and the computer is awake. If a time was missed, it runs once when you are back, not once for each time missed.
- Turning it on is for this computer only. An automation that comes with a vault, or from another computer, is off until you turn it on. If it is on in two computers, both run it: a result your notes hold already, or one that came twice, is shown once.
- If its file changes, it stops until you have looked at it and turned it on again. Renaming a tag in KastenFlow is no such change: the automation follows, and stays on.
- A captured or tagged note is taken once it has been left alone for 20 seconds, at most 50 notes in a run. Notes that were there when you turned it on do not start it, nor does what an automation wrote.
- It needs the vault's history, so that a run can be undone.

## Asking an agent

The last step can ask Claude Code, Codex or KastenFlow's built-in chat. The agent can read your notes and propose changes. What it reads is sent to that provider, as in the chat.

**Choose the model** in the same step. The list has the models that agent takes: Haiku, Sonnet, Opus and Fable for Claude Code, and for the built-in chat those your provider offers. A model that is not in the list can be named: type it and press `Enter`. If you choose none, your usual model is asked. The automation's own page says which agent and model it asks; press that line to change it.

**Claude Code and Codex** are the programs on your computer, used with your own sign-in. KastenFlow does not read or keep that sign-in. Each run counts towards your plan or your bill. Providers have their own rules for automatic use, and these change: check your provider's current terms before you turn one on.

**The built-in chat** uses a provider you set up in Settings, and that provider's key or plan pays.

The figures shown are estimates. Your provider's own page says what was really used.

## Limits

A run that meets a limit is stopped and its changes are thrown away. You can change each limit in the editor.

| Limit | At first | You can set |
| --- | --- | --- |
| Requests to the model in a run | 20 | 1 to 50 |
| Minutes in a run | 10 | 1 to 30 |
| Tokens in a run | 200,000 | 1,000 to 1,000,000 |
| Dollars in a run, where the engine tells its cost | 0.50 | 0.01 to 5 |
| Runs in a day | 10 | 1 to 50 |

**Run now** does not count towards the runs in a day. What was used before a run was stopped is still used: a limit cannot give it back.

## What is never done

- An agent's changes are never written without your click.
- An agent in an automation cannot use the web, run commands, open files outside your notes, delete or undo anything, or change settings.
- Agents cannot make, change or turn on automations.
- Nothing runs because a vault was opened: only what you turned on, on this computer.

Each automation is a Markdown file in `automations/`. [The vault format](vault-format.md#automations) describes it.
