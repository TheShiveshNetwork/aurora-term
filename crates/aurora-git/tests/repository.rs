use std::path::Path;
use std::process::Command;

fn git(cwd: &Path, args: &[&str]) {
    let status = Command::new("git").args(args).current_dir(cwd).status();
    assert!(status.unwrap().success(), "git {args:?}");
}

fn repository() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    git(dir.path(), &["init", "-q", "-b", "main"]);
    git(dir.path(), &["config", "user.name", "Test"]);
    git(dir.path(), &["config", "user.email", "test@example.com"]);
    git(dir.path(), &["config", "commit.gpgsign", "false"]);
    dir
}

fn write(dir: &tempfile::TempDir, name: &str, content: &str) {
    std::fs::write(dir.path().join(name), content).unwrap();
}

#[test]
fn log_keeps_subjects_containing_the_old_delimiter() {
    let dir = repository();
    write(&dir, "a.txt", "a");
    aurora_git::add(dir.path(), &["a.txt".into()]).unwrap();
    aurora_git::commit(dir.path(), "fix ||| parser").unwrap();

    let page = aurora_git::log(dir.path(), None, 0, &["deleted-branch".into()]).unwrap();
    assert_eq!(page.commits[0].message, "fix ||| parser");
    assert_eq!(page.current_branch.as_deref(), Some("main"));
    assert_eq!(page.branches[0].name, "main");
}

#[test]
fn log_reports_when_more_commits_exist() {
    let dir = repository();
    for message in ["one", "two", "three"] {
        git(
            dir.path(),
            &["commit", "-q", "--allow-empty", "-m", message],
        );
    }

    let first = aurora_git::log(dir.path(), Some(2), 0, &[]).unwrap();
    assert_eq!(first.commits.len(), 2);
    assert!(first.has_more);

    let second = aurora_git::log(dir.path(), Some(2), 2, &[]).unwrap();
    assert_eq!(second.commits.len(), 1);
    assert!(!second.has_more);
}

#[test]
fn non_ascii_paths_survive_status_diff_and_commit() {
    let dir = repository();
    write(&dir, "naïve file.txt", "hello\n");

    let status = aurora_git::status(dir.path()).unwrap();
    assert_eq!(status[0].path, "naïve file.txt");
    let diff = aurora_git::unstaged_diff(dir.path(), Some(&status[0].path)).unwrap();
    assert!(diff.contains("+hello"));

    aurora_git::add(dir.path(), &[status[0].path.clone()]).unwrap();
    let hash = aurora_git::commit(dir.path(), "first").unwrap();
    let files = aurora_git::commit_files(dir.path(), &hash).unwrap();
    assert_eq!(files[0].file_path, "naïve file.txt");
    let content = aurora_git::file_at_commit(dir.path(), &files[0].file_path, &hash).unwrap();
    assert_eq!(content, "hello\n");
}

#[test]
fn option_like_names_are_rejected() {
    let dir = repository();
    assert!(aurora_git::merge(dir.path(), "--strategy=owned").is_err());
    assert!(aurora_git::push(dir.path(), "--receive-pack=owned", "main").is_err());
    assert!(aurora_git::checkout(dir.path(), "-f").is_err());
    assert!(!dir.path().join("owned").exists());
}

#[test]
fn cleaning_no_paths_keeps_untracked_files() {
    let dir = repository();
    write(&dir, "keep.txt", "keep");
    aurora_git::clean(dir.path(), &[]).unwrap();
    assert!(dir.path().join("keep.txt").exists());
}

#[test]
fn branches_report_divergence_from_main() {
    let dir = repository();
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "base"]);
    git(dir.path(), &["checkout", "-q", "-b", "feature"]);
    git(
        dir.path(),
        &["commit", "-q", "--allow-empty", "-m", "ahead"],
    );

    let branches = aurora_git::list_branches(dir.path()).unwrap();
    let feature = branches
        .iter()
        .find(|branch| branch.name == "feature")
        .unwrap();
    assert!(feature.current);
    assert_eq!((feature.ahead, feature.behind), (1, 0));
}

#[test]
fn folders_outside_a_repository_have_no_history() {
    let dir = tempfile::tempdir().unwrap();
    assert!(!aurora_git::is_repo(dir.path()));
    assert!(aurora_git::log(dir.path(), None, 0, &[])
        .unwrap()
        .commits
        .is_empty());
    assert!(aurora_git::current_branch(dir.path()).is_none());
}

#[test]
fn a_remote_branch_is_renamed_on_its_remote() {
    let remote = tempfile::tempdir().unwrap();
    git(remote.path(), &["init", "-q", "--bare"]);
    let dir = repository();
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "one"]);
    let url = remote.path().to_string_lossy();
    git(dir.path(), &["remote", "add", "origin", &url]);
    git(dir.path(), &["push", "-q", "origin", "main:old"]);
    git(dir.path(), &["fetch", "-q", "origin"]);

    aurora_git::rename_remote_branch(dir.path(), "origin/old", "new").unwrap();
    let branches = aurora_git::list_branches(remote.path()).unwrap();
    let names: Vec<&str> = branches.iter().map(|branch| branch.name.as_str()).collect();
    assert!(
        names.contains(&"new") && !names.contains(&"old"),
        "{names:?}"
    );
    assert!(aurora_git::rename_remote_branch(dir.path(), "main", "new").is_err());
}

#[test]
fn a_worktree_shares_the_folder_with_the_branches() {
    let dir = repository();
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "one"]);
    let (git_dir, common_dir) = aurora_git::git_directories(dir.path()).unwrap();
    assert_eq!(git_dir, common_dir);

    let parent = tempfile::tempdir().unwrap();
    let worktree = parent.path().join("worktree");
    let path = worktree.to_string_lossy();
    git(dir.path(), &["worktree", "add", "-q", "-b", "side", &path]);
    let (git_dir, common_dir) = aurora_git::git_directories(&worktree).unwrap();
    assert_ne!(git_dir, common_dir);
    assert!(git_dir.join("HEAD").exists() && common_dir.join("refs").is_dir());
}

#[test]
fn only_the_named_file_is_discarded() {
    let dir = repository();
    write(&dir, "foo[1].txt", "a");
    write(&dir, "foo1.txt", "b");
    aurora_git::clean(dir.path(), &["foo[1].txt".to_string()]).unwrap();
    assert!(!dir.path().join("foo[1].txt").exists());
    assert!(dir.path().join("foo1.txt").exists());
}

#[test]
fn status_paths_work_from_a_subfolder() {
    let dir = repository();
    let folder = dir.path().join("sub");
    std::fs::create_dir(&folder).unwrap();
    write(&dir, "sub/new.txt", "hello\n");
    let path = aurora_git::status(&folder).unwrap().remove(0).path;
    let diff = aurora_git::unstaged_diff(&folder, Some(&path)).unwrap();
    assert!(diff.contains("+hello"));
    aurora_git::add(&folder, std::slice::from_ref(&path)).unwrap();
    assert_eq!(aurora_git::status(&folder).unwrap()[0].x, "A");
}

#[test]
fn checking_out_a_remote_branch_creates_a_local_one_that_tracks_it() {
    let remote = tempfile::tempdir().unwrap();
    git(remote.path(), &["init", "-q", "--bare"]);
    let dir = repository();
    git(dir.path(), &["commit", "-q", "--allow-empty", "-m", "one"]);
    let url = remote.path().to_string_lossy();
    git(dir.path(), &["remote", "add", "origin", &url]);
    git(dir.path(), &["push", "-q", "origin", "main:team/feature"]);
    git(dir.path(), &["fetch", "-q", "origin"]);
    let current = || aurora_git::current_branch(dir.path());

    aurora_git::checkout(dir.path(), "origin/team/feature").unwrap();
    assert_eq!(current().as_deref(), Some("team/feature"));
    aurora_git::checkout(dir.path(), "main").unwrap();
    aurora_git::checkout(dir.path(), "origin/team/feature").unwrap();
    assert_eq!(current().as_deref(), Some("team/feature"));

    let branches = aurora_git::list_branches(dir.path()).unwrap();
    let find = |name: &str| branches.iter().find(|branch| branch.name == name).unwrap();
    assert!(find("origin/team/feature").is_remote);
    assert!(!find("team/feature").is_remote && find("team/feature").current);
    assert_eq!(
        find("team/feature").remote.as_deref(),
        Some("origin/team/feature")
    );
}

#[test]
fn a_file_with_the_name_of_a_missing_branch_is_not_restored() {
    let dir = repository();
    write(&dir, "notes", "old");
    aurora_git::add(dir.path(), &["notes".into()]).unwrap();
    aurora_git::commit(dir.path(), "one").unwrap();
    write(&dir, "notes", "edited");

    assert!(aurora_git::checkout(dir.path(), "notes").is_err());
    let content = std::fs::read_to_string(dir.path().join("notes")).unwrap();
    assert_eq!(content, "edited");
}

#[test]
fn a_branch_without_commits_is_listed() {
    let dir = repository();
    let branches = aurora_git::list_branches(dir.path()).unwrap();
    assert_eq!(branches.len(), 1);
    assert!(branches[0].current && branches[0].name == "main");
}
