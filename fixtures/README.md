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
  vault: one small project with its pages, whiteboard, table and deck, a few notes
  and a week of the journal. It is written as if today were 2026-10-07, and its days
  are moved when it opens (`app/src/features/workspace/preview/example-days.ts`).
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

Git never converts line endings under this folder (`.gitattributes`:
`fixtures/** -text`), so the bytes on disk are the bytes under test. Add a new
file whenever a real note fails to round-trip; never edit an existing fixture to
make a test pass.
