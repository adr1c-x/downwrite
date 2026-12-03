use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io::Write, path::{Path, PathBuf}};

const MAX_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct FileError { pub kind: String, pub message: String }
impl FileError {
    pub fn new(kind: &str, message: impl ToString) -> Self { Self { kind: kind.into(), message: message.to_string() } }
}
impl From<std::io::Error> for FileError {
    fn from(error: std::io::Error) -> Self { Self::new("io", error) }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskDocument {
    pub name: String,
    pub path: String,
    pub content: String,
    pub version: String,
    pub line_ending: String,
    pub bom: bool,
}

pub fn fingerprint(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }

pub fn read_document(path: &Path) -> Result<DiskDocument, FileError> {
    if fs::metadata(path)?.len() > MAX_BYTES { return Err(FileError::new("size", "This file is larger than the 10 MB editing limit.")); }
    let bytes = fs::read(path)?;
    let version = fingerprint(&bytes);
    let raw = String::from_utf8(bytes).map_err(|_| FileError::new("encoding", "This file is not UTF-8 text. Convert it to UTF-8 before opening it in Downwrite."))?;
    let bom = raw.starts_with('\u{feff}');
    let line_ending = if raw.contains("\r\n") { "crlf" } else { "lf" }.to_string();
    Ok(DiskDocument {
        name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
        path: path.to_string_lossy().into_owned(), content: raw.trim_start_matches('\u{feff}').replace("\r\n", "\n"),
        version, line_ending, bom,
    })
}

pub fn disk_version(path: &Path) -> Result<Option<String>, FileError> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(fingerprint(&bytes))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

// Flush a temporary sibling, then rename over the destination. Never truncate the original.
pub fn atomic_write(path: &Path, bytes: &[u8], expected: Option<&str>, force: bool) -> Result<(), FileError> {
    let check = || -> Result<(), FileError> {
        if !force && disk_version(path)?.as_deref() != expected {
            return Err(FileError::new("conflict", "This file changed outside Downwrite. Review the disk version, save a copy, or explicitly replace it."));
        }
        Ok(())
    };
    check()?;
    let parent = path.parent().ok_or_else(|| FileError::new("path", "The destination has no parent folder."))?;
    let mut temp = tempfile::NamedTempFile::new_in(parent)?;
    if let Ok(metadata) = fs::metadata(path) { temp.as_file().set_permissions(metadata.permissions())?; }
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    check()?;
    temp.persist(path).map_err(|e| FileError::from(e.error))?;
    #[cfg(unix)]
    { fs::File::open(parent)?.sync_all()?; }
    Ok(())
}

pub fn write_document(path: &Path, content: &str, expected: Option<&str>, force: bool, line_ending: &str, bom: bool) -> Result<DiskDocument, FileError> {
    if content.len() as u64 > MAX_BYTES { return Err(FileError::new("size", "This document exceeds the 10 MB editing limit.")); }
    let text = format!("{}{}", if bom { "\u{feff}" } else { "" }, if line_ending == "crlf" { content.replace('\n', "\r\n") } else { content.into() });
    atomic_write(path, text.as_bytes(), expected, force)?;
    read_document(path)
}

/// Resolves a path to its absolute form. On Windows, `fs::canonicalize` returns
/// verbatim paths (`\\?\C:\…`), which other programs and the jump list don't
/// expect; ordinary drive paths lose that prefix. Network paths keep it.
pub fn canonical(path: impl AsRef<Path>) -> std::io::Result<PathBuf> {
    let path = fs::canonicalize(path)?;
    #[cfg(windows)]
    if let Some(rest) = path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        if rest.as_bytes().get(1) == Some(&b':') { return Ok(PathBuf::from(rest)); }
    }
    Ok(path)
}

pub fn normalize_destination(path: PathBuf) -> Result<PathBuf, FileError> {
    if path.exists() { return Ok(canonical(path)?); }
    let parent = canonical(path.parent().ok_or_else(|| FileError::new("path", "Choose a valid folder."))?)?;
    Ok(parent.join(path.file_name().ok_or_else(|| FileError::new("path", "Choose a file name."))?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_preserves_crlf_bom_and_permissions() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("note.md");
        fs::write(&path, "\u{feff}# Hello\r\n\r\n世界\r\n").unwrap();
        let doc = read_document(&path).unwrap();
        assert_eq!(doc.content, "# Hello\n\n世界\n"); assert!(doc.bom); assert_eq!(doc.line_ending, "crlf");
        write_document(&path, "# Changed\n", Some(&doc.version), false, &doc.line_ending, doc.bom).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "\u{feff}# Changed\r\n");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn external_edits_and_deletions_are_not_overwritten() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("note.md");
        fs::write(&path, "original").unwrap(); let doc = read_document(&path).unwrap();
        fs::write(&path, "external edit").unwrap();
        assert_eq!(write_document(&path, "my edit", Some(&doc.version), false, "lf", false).unwrap_err().kind, "conflict");
        assert_eq!(fs::read_to_string(&path).unwrap(), "external edit");
        fs::remove_file(&path).unwrap();
        assert_eq!(write_document(&path, "my edit", Some(&doc.version), false, "lf", false).unwrap_err().kind, "conflict");
        assert!(!path.exists());
    }

    #[test]
    fn new_files_and_explicit_overwrite_work() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("note.md");
        let doc = write_document(&path, "first", None, false, "lf", false).unwrap();
        fs::write(&path, "other").unwrap();
        write_document(&path, "approved replacement", Some(&doc.version), true, "lf", false).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "approved replacement");
    }

    #[test]
    fn canonical_paths_are_ordinary_absolute_paths() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("note.md");
        fs::write(&path, "x").unwrap();
        let canonical = canonical(dir.path().join(".").join("note.md")).unwrap();
        assert!(canonical.is_absolute());
        assert!(!canonical.to_string_lossy().starts_with(r"\\?\"));
        assert_eq!(fs::read_to_string(canonical).unwrap(), "x");
    }

    #[test]
    fn invalid_encoding_is_rejected_without_modifying_file() {
        let dir = tempfile::tempdir().unwrap(); let path = dir.path().join("binary.md");
        fs::write(&path, [255, 254, 0]).unwrap();
        assert_eq!(read_document(&path).unwrap_err().kind, "encoding");
        assert_eq!(fs::read(&path).unwrap(), [255, 254, 0]);
    }
}
