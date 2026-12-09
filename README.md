<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup.svg" width="320" alt="KastenFlow">
  </picture>
</p>

<p align="center">
  <b>Journal, notes, whiteboards and slides in one desktop app, as plain files you own.</b>
</p>

<p align="center">
  <a href="https://github.com/nbharathik/kastenflow/releases/latest"><b>Download</b></a> ·
  <a href="https://nbharathik.github.io/kastenflow/">Website</a> ·
  <a href="https://nbharathik.github.io/kastenflow/demo/">Browser demo</a> ·
  <a href="docs/guide.md">User guide</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-1c1b1a"></a>
  <img alt="Windows, macOS and Linux" src="https://img.shields.io/badge/desktop-Windows%20%7C%20macOS%20%7C%20Linux-1c1b1a">
  <img alt="Works offline" src="https://img.shields.io/badge/works-offline-1c1b1a">
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.webp">
  <img alt="KastenFlow's Home: quick actions, recent pages, open to-dos and the inbox" src="docs/screenshots/home.webp">
</picture>

| **Pages**: blocks, links, tags and properties | **Projects**: a home for pages, tasks and boards |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="site/img/page-dark.webp"><img alt="A page with tags and properties" src="site/img/page.webp" width="100%"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/project-dark.webp"><img alt="A project home" src="docs/screenshots/project.webp" width="100%"></picture> |
| **Whiteboards**: cards, stickies, arrows and a pen | **Library**: every card, filtered and sorted |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/whiteboard-dark.webp"><img alt="A whiteboard" src="docs/screenshots/whiteboard.webp" width="100%"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="site/img/library-dark.webp"><img alt="The card library" src="site/img/library.webp" width="100%"></picture> |

## Features

- **Pages and journal**: blocks, `[[links]]`, tables, callouts and equations; today's page always one click away.
- **Projects and tasks**: project homes, a task board, a timeline and a calendar.
- **Whiteboards**: cards, stickies, arrows and a pen, presented section by section.
- **Slides**: themes, charts and diagrams; a presenter view with notes, timer, gallery and laser; export to PowerPoint, PDF or HTML.
- **Databases**: tags shown as a table, board, gallery or calendar.
- **AI**: a chat panel, Ask AI on any page, and an MCP server for Claude and other agents, under the rules you set.

## Safe by design

- **Saved as you type**, to plain Markdown files on your own disk. No account needed.
- **Full history**: every change is kept; any page can be restored to an earlier version.
- **Nothing is deleted outright**: deleted items go to the trash, put-away slides to the deck's archive.
- **Backed up off your computer**: to a private GitHub repository, any Git host, or a Dropbox, Google Drive or OneDrive folder. History is never rewritten.
- **Guarded AI**: agents follow your review mode, respect locked pages, and a whole agent session undoes in one step.

See [Back up to GitHub](docs/backup.md) and the [security policy](docs/community/SECURITY.md).

## Get started

Download an installer from the [releases page](https://github.com/nbharathik/kastenflow/releases/latest), or try the [browser demo](https://nbharathik.github.io/kastenflow/demo/). To build from source, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

[User guide](docs/guide.md) · [Vault format](docs/vault-format.md) · [Deck format](docs/slides-format.md) · [MCP tools](docs/mcp-tools.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE). The Slides engine and editor (`crates/slides-*`, `packages/*`) are Apache-2.0.
