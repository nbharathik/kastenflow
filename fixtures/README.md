# Fixtures

Everything tests read lives here. Tests never touch a real vault.

- `dev-vault/`: the test vault, a small vault in KastenFlow's format with sample
  pages, boards and PDFs (`scripts/sample-pdf.mjs` writes a text primer with
  highlights, `scripts/figures-pdf.mjs` a two-page paper with three figures to
  clip, its bibliography entry included: run one again and it writes the same
  bytes). `pnpm -C app tauri:test` opens a fresh copy of it
  (scripts/test-launch.mjs), so test launches never edit it, and the browser
  preview loads it with `?samples=dev`. A new real vault starts blank.
- `preview-vault/`: what the browser preview adds to a new vault's templates,
  tags and Welcome page, and what somebody sees who looks around before making a
  vault: one small project with its pages, whiteboard, table and two decks, six more
  decks in the library, each of the eight in a design of its own, a few notes and a
  week of the journal. A deck does not say when it was edited: that stands in
  `app/src/features/workspace/preview/sample-decks.ts`. It is written as if today were 2026-10-07, and its days
  are moved when it opens (`app/src/features/workspace/preview/example-days.ts`).
  A page shows two animations; their files come from `packages/animation/gallery/`.
- `vault-1.2.5/`: a vault made and used with version 1.2.5's own programs, and partly
  written by hand: its history, settings, trash, waiting proposals and comments are
  part of it. The tests open it with today's version, which must write nothing by
  opening it and lose nothing by using it. Its hidden folders are called `dot-git`,
  `dot-kasten` and `dot-trash` here. Never make it again with a newer version.
- `roundtrip/`: tricky Markdown that must survive open-and-save byte for byte,
  both in the Rust core and through the page editor. Each file targets
  one kind of trouble: alternative list markers and emphasis styles, setext
  headings, CRLF and mixed line endings, a byte order mark, trailing whitespace,
  a missing final newline, HTML comments, footnotes, reference links and
  KastenFlow's own syntax (wiki-links, embeds, callouts, toggles, math).
- `decks/`: small KastenFlow Slides decks, one for each kind of trouble: a
  minimal deck, shapes and connectors, a text-heavy deck, four slides of
  three elements, and a deck with unknown fields that must survive a read
  and write. The tests of the Slides packages open them and re-save them
  unchanged; `cargo test -p slides-core write_fixtures -- --ignored` writes
  them again when the format changes on purpose.
- `automations/starters.json`: the automations to start from. The window and the program each have
  them, and both are tested against this file, so the two cannot drift.
- `mcp-setup.json`: the lines that point an agent at a vault (the Claude Code command,
  the `mcpServers` entry, the HTTP command, the address and the token's place), for a
  few programs and vaults. `kasten-mcp --setup` and Settings → AI agents are both
  tested against it, so what the program prints and what the app shows cannot drift.
- `agent-cli/`: lines as Claude Code (`claude -p --output-format stream-json`) and OpenCode
  (`opencode run --format json`) print them, one JSON object per line: an answer with a tool
  call, a question, a sign-in failure, a run and a refused call. The tests of the coding
  agents in the chat read them; no test starts either program.
- `oidc/`: two throwaway RSA key pairs (private halves as DER, public halves as
  JWKS) that the tests of Sign in with ChatGPT sign and check ID tokens with, in
  place of OpenAI's keys. For tests only; see its README.
- `widgets/`: widgets (docs/widgets.md) as both languages must read, change and work
  them out: `read.json`, `change.json`, `sums.json` and `names.json` (a title and the
  name sums call it). Rust and TypeScript test against the same lines. The rules they hold:
  - Reading. A tab counts as two spaces. A `- ` line always makes a part; it belongs to
    the nearest part above whose dash is further left, and so does a setting. The kind or
    the name is what stands before the first colon, in small letters. A line without one
    (or with nothing before it) is kept and noted. `problems` are in the order of the
    lines, one each for: an unknown kind (`-` alone has the kind ""), an unknown setting
    of a known kind, a line that is nothing, a second line of a setting that stands once
    (the first counts), and a part inside a kind that holds none (one note, on the first).
    `part` is null, with one `refuse`, when no part has a kind the app knows, the first
    part says `version: 2` or higher, or the text is over 64 kB.
  - Changing. A value keeps the spaces round it. Several values go to the lines of that
    name one by one; lines left over go, more are added under the last. A new setting
    stands under the last setting that comes before the part's children (else under its
    first line), set in like that one. A text without a last line end stays without.
    Runs of line breaks become one space. The same value changes no byte.
  - Sums. An empty value (null) anywhere but in the first place of `if_empty` or in
    `count` is a problem; columns leave their empty cells out. `if_empty` gives its second
    value for an empty one, for "" and for a first value that lacks something, but not for
    a mistake such as an unknown name or a division by zero. Only the branch of `if` that
    is taken is worked out. `^` goes from the right and before a minus sign. Two numbers
    are equal when they differ by less than a 1e-12th part; text is compared without
    regard to capitals; `<` compares two numbers or two days. `round` goes away from zero,
    after 15 digits (`round(1.005, 2)` is 1.01), with 0 to 10 places. At most 1000
    characters and 32 levels. Compare numbers of the tests to a billionth part.
  - `asks/`: ten everyday requests with the answers a language model gives: `good` is in the
    form, `sloppy` is wrong in one of the usual ways and is put right, `broken` is cut off
    or holds no widget. Only TypeScript reads them (`model/repair.ts`).

Git never converts line endings under this folder (`.gitattributes`:
`fixtures/** -text`), so the bytes on disk are the bytes under test. Add a new
file whenever a real note fails to round-trip; never edit an existing fixture to
make a test pass.
