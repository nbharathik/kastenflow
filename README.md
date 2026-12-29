<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup.svg" width="320" alt="KastenFlow">
  </picture>
</p>

<p align="center">
  <b>Notes, projects and talks in one desktop app, as plain files on your own computer.</b>
</p>

<p align="center">
  <a href="https://github.com/nbharathik/kastenflow/releases/latest"><b>Download</b></a> &nbsp;|&nbsp;
  <a href="https://nbharathik.github.io/kastenflow/demo/">Try it in your browser</a> &nbsp;|&nbsp;
  <a href="https://nbharathik.github.io/kastenflow/">Website</a> &nbsp;|&nbsp;
  <a href="docs/guide.md">User guide</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.webp">
  <img alt="KastenFlow's Home, with what to go on with, what needs an answer and the projects" src="docs/screenshots/home.webp">
</picture>

KastenFlow is for people who read, think and then have to explain it. It runs on Windows, macOS and Linux, works offline and needs no account.

## What you can do

- **Write** pages that link to each other, and see the pages of a tag as a table, a board, a gallery, a calendar or a timeline.
- **Give a talk** from a page or with the full slide editor, and export it to PowerPoint, PDF or one web page.
- **Keep projects moving** with whiteboards, and with to-dos from every page in one list and a calendar.
- **Read and cite** papers, and write your own with the LaTeX plugin.
- **Share** a page, a project or a deck on a website of your own, when you want others to see it.

Click a picture to see it large.

<table>
  <tr>
    <td width="33%" valign="top"><a href="site/img/page.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/page-dark.webp"><img alt="A page with tags and properties" src="site/img/page.webp" width="100%"></picture></a><br><b>Pages</b><br><sub>Text, tables, equations and widgets, linked to each other</sub></td>
    <td width="33%" valign="top"><a href="site/img/database.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/database-dark.webp"><img alt="A tag's pages on a board, by their status" src="site/img/database.webp" width="100%"></picture></a><br><b>Databases</b><br><sub>The pages of a tag as a table, board, calendar or timeline</sub></td>
    <td width="33%" valign="top"><a href="docs/screenshots/project.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/project-dark.webp"><img alt="The home of a project" src="docs/screenshots/project.webp" width="100%"></picture></a><br><b>Projects</b><br><sub>Pages, to-dos and the next step in one place</sub></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><a href="site/img/slides.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/slides-dark.webp"><img alt="The slide editor with a chart" src="site/img/slides.webp" width="100%"></picture></a><br><b>Slides</b><br><sub>Charts, code and formulas that appear step by step</sub></td>
    <td width="33%" valign="top"><a href="docs/screenshots/animation.gif"><picture><img alt="An animation: a point goes round a circle and its height draws the sine curve" src="docs/screenshots/animation.gif" width="100%"></picture></a><br><b>Animations</b><br><sub>Say what to explain, and the assistant writes it</sub></td>
    <td width="33%" valign="top"><a href="docs/screenshots/presenter-view.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/presenter-view-dark.webp"><img alt="The presenter window with notes, the next slide and the time" src="docs/screenshots/presenter-view.webp" width="100%"></picture></a><br><b>Presenting</b><br><sub>Your notes, the next slide and the time</sub></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><a href="docs/screenshots/whiteboard.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/whiteboard-dark.webp"><img alt="A whiteboard with cards and arrows" src="docs/screenshots/whiteboard.webp" width="100%"></picture></a><br><b>Whiteboards</b><br><sub>Your notes as cards, joined with arrows</sub></td>
    <td width="33%" valign="top"><a href="site/img/pdf.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/img/pdf-dark.webp"><img alt="A PDF with highlights beside it" src="site/img/pdf.webp" width="100%"></picture></a><br><b>Papers</b><br><sub>Highlights that become cards, and references to cite</sub></td>
    <td width="33%" valign="top"><a href="docs/screenshots/on-a-phone.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/on-a-phone-dark.webp"><img alt="The phone viewer with sample notes" src="docs/screenshots/on-a-phone.webp" width="100%"></picture></a><br><b>On your phone</b><br><sub>Read, search and send a quick note back</sub></td>
  </tr>
</table>

## Start

- **Download** an installer from the [releases page](https://github.com/nbharathik/kastenflow/releases/latest). The installers are not code-signed yet, so Windows and macOS ask once before the first start.
- **Try it** in the [browser demo](https://nbharathik.github.io/kastenflow/demo/), with sample notes and nothing to install.
- **Build it** from source: [CONTRIBUTING.md](CONTRIBUTING.md) has the steps.

## Connect an agent

AI is optional. There is a chat in the app, and Claude Code and Codex can run in a terminal beside your notes. They and other MCP clients can also connect from outside:

```sh
claude mcp add --scope user kasten -- kasten-app --mcp --vault ~/Notes
```

**Settings → AI agents** copies this line with the right path. You choose how much an agent may do alone, and you can undo a change or a whole session. More in [Agents](docs/agents.md).

## How your notes are kept safe

- **Plain files.** Pages are Markdown, whiteboards are JSON Canvas and a deck is one text file, all in a folder you choose.
- **Every change is kept** in a git history on your computer, and any page can go back to an earlier version. What you delete waits in the trash.
- **A private backup** if you want one: a private GitHub repository, which also keeps your computers the same, another git host, or a folder that Dropbox, Google Drive or OneDrive keeps in step.

See [GitHub sync and backup](docs/backup.md) and the [security policy](docs/community/SECURITY.md).

## Guides

| | |
| --- | --- |
| Start here | [User guide](docs/guide.md), [What is new](docs/whats-new.md), [All keys](docs/keys.md), [Coming from another app](docs/import.md) |
| Write | [Pages](docs/pages.md), [Keys while you write](docs/writing-keys.md), [Tables and databases](docs/databases.md), [Widgets](docs/widgets.md), [Smart pages](docs/smart-pages.md) |
| Plan and find | [Your day](docs/day.md), [Projects](docs/projects.md), [Whiteboards and diagrams](docs/whiteboards.md), [Find things again](docs/search.md) |
| Show and share | [Slides](docs/slides.md), [Presenting](docs/presenting.md), [Animations](docs/animations.md), [Publish a page](docs/publishing.md), [What each export keeps](docs/exports.md) |
| Read | [Papers and references](docs/papers.md), [Keep things from the web](docs/captures.md), [LaTeX](docs/latex.md) |
| Safe and everywhere | [GitHub sync and backup](docs/backup.md), [On your phone](docs/on-your-phone.md) |
| AI and plugins | [Chat](docs/chat.md), [Agents](docs/agents.md), [Automations](docs/automations.md), [MCP tools](docs/mcp-tools.md), [Plugins](docs/plugins.md) |
| Reference | [Command line](docs/command-line.md), [Vault format](docs/vault-format.md), [Deck format](docs/slides-format.md), [Third-party software](docs/third-party.md) |

Every change is in the [changelog](CHANGELOG.md).

## Licence

[MIT](LICENSE). The slides engine and editor (`crates/slides-*` and `packages/*`) are Apache-2.0.
