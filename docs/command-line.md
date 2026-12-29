# The command line

`kastenflow` does much of what the app does, without its window; `kasten` is its older
name. It works on the vault in the folder you are in, or on another with
`--vault ~/Notes`. With `--json` it answers for other programs, and `kastenflow help`
lists every option.

```sh
kastenflow capture "Call Ana tomorrow 14:00 #work"
kastenflow search lighthouse --limit 5
kastenflow verify
```

| Command | What it does |
| --- | --- |
| `init [FOLDER]` | Makes a new vault, or finishes one; `--name` names it |
| `capture TEXT` | Keeps a thought in the inbox. A day, `#tags`, `>project` and `[]` for a to-do are read from the words; `--plain` keeps it as typed |
| `search WORDS` | Searches the text of every note; `--limit 20` sets how many |
| `verify` | Checks that the vault is whole, and with `--remote` the backup too |
| `history [NOTE]` | Shows the versions of the vault, or of one note |
| `restore NOTE VERSION` | Brings a note back as it was; `--vault-wide VERSION` does it for everything |
| `import FOLDER` | Brings notes in from another app or folder; `--dry-run` only looks |
| `undo VERSION` | Takes one change back, such as an import |
| `reindex` | Builds the search index again from the files |
| `start-history` | Starts keeping history in a vault that has none |
| `sessions` | Lists what agents did, session by session |
| `undo-session ID` | Takes back everything one agent session changed |
| `proposals` | Lists agents' changes that wait for you; `--diff` shows the lines |
| `accept ID` | Accepts a waiting change |
| `reject ID` | Declines a waiting change |
| `trust ID` | Lifts the soft limits of an agent's session for an hour, or for `--minutes` |
| `stop-trusting ID` | Holds that session to the limits again, at once |
| `tools [WORDS]` | For agents: lists their tools, or those for a task |
| `tool NAME` | For agents: runs one tool, under the agent's rules |
| `backup-file FOLDER` | Writes the whole vault into one backup file |
| `clone-backup SOURCE FOLDER` | Restores a vault from a backup file or a git address |
| `get-latest` | Brings in what another computer backed up |
| `backup-now` | Backs up now and says what happened |
| `backup-status` | Says what waits, when the last backup was and which files are left out |

Slides have a command of their own, `slides`: see [Slides](slides.md). Agents in a
terminal use `kastenflow tools` and `kastenflow tool`: see
[MCP tools](mcp-tools.md#from-a-terminal).
