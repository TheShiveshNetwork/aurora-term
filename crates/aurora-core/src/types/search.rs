use serde::Serialize;

/// One match within a line. Every offset counts UTF-16 code units, because the
/// frontend slices JavaScript strings with them.
#[derive(Debug, Clone, Serialize)]
pub struct FileSearchMatch {
    pub path: String,
    pub line_number: usize,
    pub column: usize,
    pub line: String,
    pub match_start: usize,
    pub match_end: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchResult {
    pub path: String,
    pub matches: Vec<FileSearchMatch>,
}
