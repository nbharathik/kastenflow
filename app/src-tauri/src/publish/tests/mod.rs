//! Publishing against a GitHub in memory, with a vault in a temporary folder.

mod fake;
mod files;
mod pages;
mod pictures;
mod setup;
mod whole_way;

use super::html::POLICY;

pub const SITE: &str = "https://ada.github.io/pages/";

/// A page as the renderer makes them, with `body` in it.
pub fn page(body: &str) -> String {
    format!(
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n\
         <meta http-equiv=\"Content-Security-Policy\" content=\"{POLICY}\">\n\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n\
         <meta name=\"robots\" content=\"noindex\">\n<title>A page</title>\n\
         </head>\n<body>\n{body}\n</body>\n</html>\n"
    )
}
