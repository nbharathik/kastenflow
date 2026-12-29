//! A settings file that only its owner may read is still so after KastenFlow wrote it.

use std::os::unix::fs::PermissionsExt;

use super::write_whole;

#[test]
fn who_may_read_the_file_stays_as_it_was() {
    let dir = std::env::temp_dir().join(format!("kasten-mcp-setup-rights-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("config.toml");
    std::fs::write(&file, "key = \"secret\"\n").unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)).unwrap();
    let written = write_whole(&file, "key = \"secret\"\nmore = 1\n");
    let mode = std::fs::metadata(&file).unwrap().permissions().mode() & 0o777;
    let text = std::fs::read_to_string(&file).unwrap();
    let _ = std::fs::remove_dir_all(&dir);
    written.unwrap();
    assert_eq!((mode, text.ends_with("more = 1\n")), (0o600, true));
}
