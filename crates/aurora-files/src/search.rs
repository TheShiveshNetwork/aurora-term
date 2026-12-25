use std::fs;
use std::path::Path;

use aurora_core::types::search::{FileSearchMatch, SearchResult};
use aurora_core::AppError;
use globset::{Glob, GlobSet, GlobSetBuilder};
use ignore::WalkBuilder;
use regex::{Regex, RegexBuilder};

use crate::listing::relative_path;

const MAX_FILES: usize = 5000;
const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_MATCHES_PER_FILE: usize = 100;
const MAX_MATCHES_PER_LINE: usize = 5;

pub struct SearchOptions {
    /// Globs of the files to search. All files when empty.
    pub include_patterns: Vec<String>,
    pub exclude_patterns: Vec<String>,
    pub case_sensitive: bool,
    /// How many files with matches to return at most.
    pub max_results: usize,
}

/// Find `query` literally in the text files below `root`.
pub fn search_contents(
    root: &Path,
    query: &str,
    options: &SearchOptions,
) -> Result<Vec<SearchResult>, AppError> {
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let query = RegexBuilder::new(&regex::escape(query))
        .case_insensitive(!options.case_sensitive)
        .build()
        .map_err(|e| AppError::Io(format!("Invalid search: {e}")))?;
    let included = glob_set(&options.include_patterns)?;
    let excluded = glob_set(&options.exclude_patterns)?;

    let mut results: Vec<SearchResult> = WalkBuilder::new(root)
        .build()
        .flatten()
        .filter(|entry| entry.file_type().is_some_and(|kind| kind.is_file()))
        .filter(|entry| {
            let path = relative_path(root, entry.path());
            (included.is_empty() || included.is_match(&path)) && !excluded.is_match(&path)
        })
        .filter_map(|entry| search_file(entry.path(), &query))
        .take(options.max_results.min(MAX_FILES))
        .collect();
    results.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(results)
}

fn glob_set(patterns: &[String]) -> Result<GlobSet, AppError> {
    let invalid = |e: globset::Error| AppError::Io(format!("Invalid file pattern: {e}"));
    let mut builder = GlobSetBuilder::new();
    for pattern in patterns {
        builder.add(Glob::new(pattern).map_err(invalid)?);
    }
    builder.build().map_err(invalid)
}

/// The matches in a file, or `None` if there are none or it is not a text file
/// of reasonable size.
fn search_file(path: &Path, query: &Regex) -> Option<SearchResult> {
    if fs::metadata(path).ok()?.len() > MAX_FILE_BYTES {
        return None;
    }
    let content = fs::read_to_string(path).ok()?;
    if content.contains('\0') {
        return None;
    }
    let path = path.to_string_lossy().into_owned();
    let matches: Vec<FileSearchMatch> = content
        .lines()
        .enumerate()
        .flat_map(|(index, line)| {
            let path = &path;
            query
                .find_iter(line)
                .take(MAX_MATCHES_PER_LINE)
                .map(move |found| {
                    let match_start = utf16_length(&line[..found.start()]);
                    FileSearchMatch {
                        path: path.clone(),
                        line_number: index + 1,
                        column: match_start + 1,
                        line: line.to_string(),
                        match_start,
                        match_end: match_start + utf16_length(found.as_str()),
                    }
                })
        })
        .take(MAX_MATCHES_PER_FILE)
        .collect();
    (!matches.is_empty()).then_some(SearchResult { path, matches })
}

fn utf16_length(text: &str) -> usize {
    text.encode_utf16().count()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn search(root: &Path, query: &str, include: &[&str]) -> Vec<SearchResult> {
        let options = SearchOptions {
            include_patterns: include.iter().map(|pattern| pattern.to_string()).collect(),
            exclude_patterns: vec!["*.min.js".to_string()],
            case_sensitive: false,
            max_results: 10,
        };
        search_contents(root, query, &options).unwrap()
    }

    #[test]
    fn offsets_count_utf16_units() {
        let root = tempfile::tempdir().unwrap();
        // The lower case of 'İ' is longer, which shifts naive byte offsets.
        fs::write(root.path().join("a.txt"), "x\nİ😀 Needle needle\n").unwrap();

        let results = search(root.path(), "NEEDLE", &[]);
        let matches = &results[0].matches;
        assert_eq!(matches.len(), 2);
        assert_eq!(matches[0].line_number, 2);
        assert_eq!((matches[0].match_start, matches[0].match_end), (4, 10));
        assert_eq!(matches[1].match_start, 11);
    }

    #[test]
    fn patterns_and_special_characters_are_respected() {
        let root = tempfile::tempdir().unwrap();
        for name in ["a.js", "a.min.js", "a.ts"] {
            fs::write(root.path().join(name), "f(x)").unwrap();
        }
        let results = search(root.path(), "f(x", &["*.js"]);
        assert_eq!(results.len(), 1);
        assert!(results[0].path.ends_with("a.js"));
        assert!(search(root.path(), "", &[]).is_empty());
    }

    #[test]
    fn the_limit_per_line_does_not_hide_other_lines() {
        let root = tempfile::tempdir().unwrap();
        fs::write(root.path().join("a.txt"), "aaaaaaaaaa\na\n").unwrap();
        let results = search(root.path(), "a", &[]);
        assert_eq!(results[0].matches.len(), 6);
    }
}
