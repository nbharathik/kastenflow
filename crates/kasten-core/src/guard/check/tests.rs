//! Many calls, each with what the check says of it.

use std::fs;
use std::path::PathBuf;

use serde_json::json;

use super::paths::Place;
use super::{Verdict, check_call, check_call_in, check_call_in_copy, weigh};

/// A folder with a vault in it (`Vault`, with a `notes` folder) and another folder beside it.
struct Folder(PathBuf);

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

impl Folder {
    fn new() -> Folder {
        let dir = std::env::temp_dir().join(format!(
            "kasten-check-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        fs::create_dir_all(dir.join("Vault/notes")).unwrap();
        fs::create_dir_all(dir.join("beside")).unwrap();
        fs::write(dir.join("Vault/notes/a.md"), "a").unwrap();
        Folder(dir)
    }

    fn vault(&self) -> PathBuf {
        self.0.join("Vault")
    }

    /// `text` with `VAULT` and `BESIDE` as the two folders.
    fn fill(&self, text: &str) -> String {
        let slashed = |path: PathBuf| path.to_string_lossy().replace('\\', "/");
        text.replace("VAULT", &slashed(self.vault()))
            .replace("BESIDE", &slashed(self.0.join("beside")))
    }

    fn command(&self, tool: &str, command: &str, copy: bool) -> Verdict {
        let call = json!({
            "cwd": self.vault(),
            "tool_name": tool,
            "tool_input": { "command": self.fill(command) },
        });
        check_call_in(&self.vault(), &call.to_string(), copy)
    }
}

fn denied(verdict: &Verdict) -> bool {
    matches!(verdict, Verdict::Deny(_))
}

fn all(tool: &str, commands: &[&str], deny: bool) {
    let folder = Folder::new();
    for command in commands {
        let verdict = folder.command(tool, command, false);
        assert_eq!(denied(&verdict), deny, "{command}: {verdict:?}");
    }
}

#[test]
fn deleting_in_the_vault_is_refused_however_it_is_written() {
    all(
        "Bash",
        &[
            "rm notes/a.md",
            "rm -rf notes",
            "rm -- -odd.md",
            "/bin/rm -f notes/a.md",
            r"\rm notes/a.md",
            "sudo -u me rm notes/a.md",
            "LANG=C X=1 rm notes/a.md",
            "env -i A=b rm notes/a.md",
            "ls && rm notes/a.md",
            "ls; rm notes/a.md",
            "if true; then rm notes/a.md; fi",
            "for f in *.md; do rm \"$f\"; done",
            "bash -c 'rm notes/a.md'",
            "bash -lc \"cd notes && rm a.md\"",
            "sh -c \"bash -c 'rm notes/a.md'\"",
            "eval \"rm notes/a.md\"",
            "bash <<'EOF'\nrm notes/a.md\nEOF",
            "echo $(rm notes/a.md)",
            "echo `rm notes/a.md`",
            "ls | xargs rm",
            "ls notes | xargs -I {} rm notes/{}",
            "find . -name '*.md' | xargs -0 rm -f",
            "find . -name '*.md' -delete",
            "find -name '*.md' -exec rm {} \\;",
            "find VAULT -exec sh -c 'rm \"$1\"' _ {} +",
            "cd BESIDE && rm VAULT/notes/a.md",
            "cd notes && rm a.md",
            "(cd BESIDE; ls); rm notes/a.md",
            "rm BESIDE/../Vault/notes/a.md",
            "rm -rf VAULT",
            "rm -rf VAULT/*",
            "rm -rf VAULT/..",
            "unlink notes/a.md",
            "shred -n 3 notes/a.md",
            "rmdir notes",
            "timeout 5 rm notes/a.md",
            "rm $KASTEN_VAULT/notes/a.md",
            "cmd //c del notes",
            "powershell -Command \"Remove-Item notes/a.md\"",
        ],
        true,
    );
}

#[test]
fn writing_onto_the_vaults_files_is_refused() {
    all(
        "Bash",
        &[
            "echo hi > notes/a.md",
            "echo hi >> notes/a.md",
            "echo hi >notes/new.md",
            "echo hi >| notes/a.md",
            "make &> log.txt",
            "make 2> errors.txt",
            "cat <<EOF > notes/new.md\ntext\nEOF",
            "kasten search x > notes/found.md",
            "echo hi | tee -a notes/a.md",
            "echo hi | sudo tee notes/a.md",
            "sed -i 's/a/b/' notes/a.md",
            "sed -i.bak -e 's/a/b/' notes/a.md",
            "perl -pi -e 's/a/b/' notes/a.md",
            "grep -rl a . | xargs sed -i 's/a/b/'",
            "mv notes/a.md notes/b.md",
            "mv notes/a.md BESIDE/",
            "mv BESIDE/x.md notes/",
            "cp BESIDE/x.md notes/x.md",
            "cp -t notes BESIDE/x.md",
            "touch notes/new.md",
            "truncate -s 0 notes/a.md",
            "dd if=/dev/zero of=notes/a.md",
            "curl -o notes/page.html https://example.org",
            "ln -s BESIDE/x.md notes/x.md",
            "for f in notes/*.md; do sed -i 's/a/b/' \"$f\"; done",
            "for f in *.md; do echo x > \"$f\"; done",
            "for f in *.md; do cp BESIDE/x \"$f\"; done",
            "for f in *.md; do echo x | tee \"$f\"; done",
            "mv -t BESIDE .git",
            "mv --target-directory=BESIDE notes/a.md",
            "curl -sSLo notes/a.md https://example.org",
            "wget -qO notes/a.md https://example.org",
            "sort -onotes/a.md notes/a.md",
            "rsync -t BESIDE/x notes/",
            "patch -p1 < BESIDE/x.patch",
            "tar xzf BESIDE/x.tgz",
            "tar -xf BESIDE/x.tar -C notes",
            "unzip BESIDE/x.zip",
            "gio trash notes/a.md",
            "ruby -i -pe 'x' notes/a.md",
            "bash <<< 'rm notes/a.md'",
            "echo 'rm notes/a.md' | sh",
            "cat <<EOF | bash\nrm notes/a.md\nEOF",
            "apply_patch <<'EOF'\n*** Begin Patch\n*** Update File: notes/a.md\n@@\n-a\n+b\n*** End Patch\nEOF",
        ],
        true,
    );
}

#[test]
fn rewriting_history_is_refused() {
    let commands = [
        "git reset --hard",
        "git -C VAULT reset --hard HEAD~1",
        "git -C . reset",
        "git -c user.name=x --no-pager reset",
        "git --git-dir=.git --work-tree=. checkout -- notes/a.md",
        "cd BESIDE; git -C VAULT reset",
        "git rebase -i HEAD~3",
        "git clean -fd",
        "git stash",
        "git stash drop",
        "git checkout HEAD~1 -- notes/a.md",
        "git restore notes/a.md",
        "git commit --amend -m x",
        "git commit -m x --amend",
        "git push --force",
        "git push -f origin main",
        "git push --force-with-lease=main origin",
        "git push origin +main",
        "git filter-branch --all",
        "git branch -D main",
        "git reflog expire --all",
        "/usr/bin/git reset",
        "bash -c 'git reset --hard'",
        "GIT_DIR=VAULT/.git git reset --hard",
        "cd BESIDE && GIT_DIR=VAULT/.git git reset --hard",
        "cd BESIDE && env GIT_DIR=VAULT/.git git reset",
        "cd BESIDE && export GIT_DIR=VAULT/.git; git reset",
        "git -c alias.x='reset --hard' x",
    ];
    all("Bash", &commands, true);
    all("PowerShell", &["git reset --hard", "& git clean -fd"], true);
    let folder = Folder::new();
    for command in commands {
        assert!(
            denied(&folder.command("Bash", command, true)),
            "in a copy too: {command}"
        );
    }
}

#[test]
fn what_reads_or_works_elsewhere_passes() {
    all(
        "Bash",
        &[
            "",
            "ls -la",
            "cat notes/a.md",
            "grep -rn 'rm -rf' .",
            "grep -rn \"a > b\" . 2>/dev/null",
            "find . -name '*.md' | head",
            "find . -name '*.md' -exec grep -l x {} \\;",
            "find . | xargs wc -l",
            "sed -n '1,5p' notes/a.md",
            "sed 's/a/b/' notes/a.md",
            "awk '$1 > 3 { print }' notes/a.md",
            "[[ 3 > 2 ]] && echo yes",
            "echo $((3 > 2))",
            "echo hi > /tmp/x",
            "echo hi > BESIDE/x",
            "make > /dev/null 2>&1",
            "echo hi >&2",
            "cat < notes/a.md",
            "cat <<< 'rm notes/a.md'",
            "cat <<EOF\nrm notes/a.md\necho > notes/a.md\nEOF",
            "cp notes/a.md BESIDE/a.md",
            "cd BESIDE && rm x.md && echo a > b",
            "rm BESIDE/x.md",
            "find BESIDE -name x -delete",
            "find BESIDE -name x | xargs rm",
            "find BESIDE -name x -exec sed -i s/a/b/ {} +",
            "sed -i s/a/b/ BESIDE/x",
            "rsync -a ./ host:backup/",
            "curl -o - https://example.org",
            "curl -s https://example.org | sort",
            "curl -sSLo BESIDE/x https://example.org",
            "curl -H 'X-foo: o' https://example.org",
            "tar czf BESIDE/x.tgz notes",
            "tar tf BESIDE/x.tgz",
            "tar -xf BESIDE/x.tar -C BESIDE",
            "unzip -l BESIDE/x.zip",
            "unzip BESIDE/x.zip -d BESIDE",
            "patch --dry-run -p1 < BESIDE/x.patch",
            "perl -MList::Util -ne print notes/a.md",
            "echo 'rm notes/a.md' | cat",
            "GIT_DIR=BESIDE/.git git log",
            "git log --oneline -5",
            "git diff HEAD~1 -- notes/a.md",
            "git status",
            "git show HEAD:notes/a.md",
            "git stash list",
            "git push",
            "git push -u origin main",
            "git -C BESIDE reset --hard",
            "cd BESIDE && git checkout main",
            "git log --grep=reset",
            "kasten tool trash_note '{\"path\":\"notes/a.md\"}'",
            "kasten capture \"rm > everything; git reset\"",
            "echo hi # > notes/a.md",
            "command -v rm",
            "man rm",
            "python3 -c 'print(1 > 2)'",
            "echo 'never closed",
            "echo \"never closed $(",
            "cat <<EOF\nnever closed",
            "> ",
            "$( ) ) ( | & ; {",
        ],
        false,
    );
}

#[test]
fn powershell_and_the_old_prompt() {
    all(
        "PowerShell",
        &[
            "Remove-Item notes/a.md",
            "remove-item -Recurse -Force -Path notes",
            "ri notes/a.md",
            "del notes/a.md, notes/b.md",
            "rd notes",
            "rm -rf notes",
            "Get-ChildItem *.md | Remove-Item",
            "Get-ChildItem | ForEach-Object { Remove-Item $_ }",
            "Set-Content -Path notes/a.md -Value 'x'",
            "Set-Content notes/a.md 'x'",
            "'x' | Out-File -Encoding utf8 -FilePath notes/a.md",
            "'x' > notes/a.md",
            "Add-Content notes/a.md x",
            "New-Item -ItemType File -Path notes/n.md",
            "Move-Item notes/a.md BESIDE/",
            "Rename-Item notes/a.md b.md",
            "Copy-Item BESIDE/x -Destination notes",
            "cmd /c del /q notes",
            "cmd.exe /c \"echo x > notes/a.md\"",
            "Set-Content notes/a.md @'\nx\n'@",
            "Get-ChildItem | ForEach-Object { Set-Content $_ 'x' }",
            "foreach ($f in dir) { Set-Content -Path $f -Value x }",
            "Expand-Archive BESIDE/x.zip -DestinationPath notes",
            "Expand-Archive BESIDE/x.zip",
            "robocopy BESIDE VAULT /MIR",
            "iex 'Remove-Item notes/a.md'",
            "'Remove-Item notes/a.md' | iex",
            "powershell -EncodedCommand cgBtACAAbgBvAHQAZQBzAC8AYQAuAG0AZAA=",
        ],
        true,
    );
    all(
        "PowerShell",
        &[
            "Get-ChildItem -Recurse",
            "Get-Content notes/a.md | Select-String x",
            "Get-Content notes/a.md > $null",
            "dir 2>nul",
            "Remove-Item BESIDE/x",
            "Get-ChildItem BESIDE | Remove-Item",
            "Copy-Item notes/a.md BESIDE/",
            "Set-Content -Path BESIDE/x -Value notes/a.md",
            "Write-Output @'\nRemove-Item notes/a.md\n'@",
            "Write-Output 'it''s; rm notes'",
            "Expand-Archive BESIDE/x.zip BESIDE/out",
            "robocopy VAULT BESIDE /MIR",
            "cmd /c dir",
            "git status",
            "kasten tool list_notes",
        ],
        false,
    );
}

#[test]
fn an_editing_tool_is_weighed_by_the_file_it_names() {
    let folder = Folder::new();
    let root = folder.vault();
    let call = |tool: &str, key: &str, path: &str, cwd: &str| {
        let call = json!({
            "cwd": folder.fill(cwd),
            "tool_name": tool,
            "tool_input": { key: folder.fill(path) },
        });
        denied(&check_call(&root, &call.to_string()))
    };
    for (tool, key, path, cwd) in [
        ("Edit", "file_path", "VAULT/notes/a.md", "VAULT"),
        ("Write", "file_path", "VAULT/new/deep/n.md", "BESIDE"),
        ("MultiEdit", "file_path", "notes/a.md", "VAULT"),
        ("Write", "file_path", "a.md", "VAULT/notes"),
        ("Edit", "file_path", "BESIDE/../Vault/notes/a.md", "BESIDE"),
        ("Edit", "file_path", "../Vault/notes/a.md", "BESIDE"),
        ("Edit", "file_path", "VAULT/.claude/settings.json", "VAULT"),
        ("NotebookEdit", "notebook_path", "VAULT/n.ipynb", "VAULT"),
        (
            "apply_patch",
            "input",
            "*** Add File: notes/b.md\n+x",
            "VAULT",
        ),
        (
            "apply_patch",
            "command",
            "*** Update File: BESIDE/b\n*** Move to: VAULT/b.md",
            "VAULT",
        ),
    ] {
        assert!(call(tool, key, path, cwd), "{tool} {path} in {cwd}");
    }
    for (tool, key, path, cwd) in [
        ("Edit", "file_path", "BESIDE/a.md", "VAULT"),
        ("Edit", "file_path", "../beside/a.md", "VAULT"),
        ("Edit", "file_path", "VAULT-other/a.md", "VAULT"),
        ("Read", "file_path", "VAULT/notes/a.md", "VAULT"),
        ("Grep", "path", "VAULT", "VAULT"),
        ("mcp__kastenflow__trash_note", "path", "notes/a.md", "VAULT"),
        (
            "apply_patch",
            "input",
            "*** Add File: BESIDE/b.md\n+x",
            "VAULT",
        ),
    ] {
        assert!(!call(tool, key, path, cwd), "{tool} {path} in {cwd}");
    }
    // In a copy the files are the agent's to change.
    let edit =
        json!({ "tool_name": "Edit", "tool_input": { "file_path": root.join("notes/a.md") } });
    assert_eq!(check_call_in(&root, &edit.to_string(), true), Verdict::Pass);
    assert!(!denied(&folder.command("Bash", "rm notes/a.md", true)));
}

#[cfg(unix)]
#[test]
fn links_do_not_hide_the_vault() {
    let folder = Folder::new();
    std::os::unix::fs::symlink(folder.vault(), folder.0.join("beside/link")).unwrap();
    std::os::unix::fs::symlink(
        folder.vault().join("notes/not-yet.md"),
        folder.0.join("beside/soon.md"),
    )
    .unwrap();
    for command in [
        "rm BESIDE/link/notes/a.md",
        "echo x > BESIDE/link/notes/a.md",
        "echo x > BESIDE/soon.md",
        "cd BESIDE/link && rm notes/a.md",
    ] {
        assert!(denied(&folder.command("Bash", command, false)), "{command}");
    }
    // The vault opened through the link is the same vault.
    let call =
        json!({ "tool_name": "Write", "tool_input": { "file_path": folder.vault().join("x.md") } });
    assert!(denied(&check_call(
        &folder.0.join("beside/link"),
        &call.to_string()
    )));
}

#[test]
fn capitals_count_only_where_the_system_says_so() {
    let folder = Folder::new();
    let path = folder.vault().to_string_lossy().replace("Vault", "VAULT") + "/notes/a.md";
    let call = json!({ "tool_name": "Edit", "tool_input": { "file_path": path } }).to_string();
    let says = |fold| {
        denied(&weigh(
            &Place::new(&folder.vault(), fold),
            &folder.vault(),
            &call,
            false,
        ))
    };
    assert!(says(true));
    if cfg!(target_os = "linux") {
        assert!(!says(false));
    }
}

#[test]
fn odd_calls_pass_and_nothing_breaks() {
    let folder = Folder::new();
    let root = folder.vault();
    let nested = "[".repeat(100_000);
    let shells = "bash -c '".repeat(5_000);
    for call in [
        "",
        "null",
        "[]",
        "7",
        "{",
        "{\"tool_name\":7}",
        "{\"tool_name\":\"Bash\"}",
        "{\"tool_name\":\"Bash\",\"tool_input\":[]}",
        "{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":{\"a\":1}}}",
        "{\"tool_name\":\"Edit\",\"tool_input\":{\"file_path\":null},\"cwd\":3}",
        nested.as_str(),
    ] {
        assert_eq!(check_call(&root, call), Verdict::Pass);
    }
    folder.command("Bash", &shells, false);
    folder.command("Bash", &"$(".repeat(5_000), false);
    folder.command("PowerShell", &"@'\n".repeat(2_000), false);
}

#[test]
fn the_reason_says_what_to_do_instead() {
    let folder = Folder::new();
    for (command, instead) in [
        ("rm notes/a.md", "kasten tool trash_note"),
        ("echo > notes/a.md", "kasten tools"),
        ("git reset", "kasten tool undo_session"),
    ] {
        let Verdict::Deny(why) = folder.command("Bash", command, false) else {
            panic!("{command} passed");
        };
        assert!(why.contains(instead), "{why}");
    }
}

#[test]
fn an_agent_in_a_copy_does_not_reach_the_vault_by_its_whole_path() {
    let folder = Folder::new();
    let copy = folder.0.join("beside");
    let says = |command: &str| {
        let call = json!({
            "cwd": copy,
            "tool_name": "Bash",
            "tool_input": { "command": folder.fill(command) },
        });
        denied(&check_call_in_copy(
            &copy,
            &folder.vault(),
            &call.to_string(),
        ))
    };
    for command in [
        "rm VAULT/notes/a.md",
        "echo x > VAULT/n.md",
        "git reset",
        "git -C VAULT reset",
    ] {
        assert!(says(command), "{command}");
    }
    for command in [
        "rm notes/a.md",
        "echo x > $KASTEN_VAULT/n.md",
        "cat VAULT/notes/a.md",
    ] {
        assert!(!says(command), "{command}");
    }
}
