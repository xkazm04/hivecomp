//! Path traversal protection for client-supplied path components.
//!
//! Tauri commands are invokable from any renderer context (and therefore
//! reachable via an XSS payload). Several model-management commands accept a
//! `filename` and/or `subdirectory` from the frontend and `join` them onto a
//! trusted base directory. Without validation, a value such as `..\..\..\..`,
//! `/etc/passwd`, or `C:\Windows\System32\...` would let the renderer escape
//! the models directory and read or write arbitrary files (the download path
//! does `create_dir_all` + write).
//!
//! This module performs **lexical** validation only. We deliberately avoid
//! `Path::canonicalize`, because write targets (download destinations) may not
//! exist yet and canonicalization would fail or behave inconsistently across
//! platforms. Instead we reject dangerous components up front and then assert,
//! after a lexical `..`-collapsing normalization, that the result still lives
//! inside the base directory.

use std::path::{Component, Path, PathBuf};

use crate::errors::{AppError, ErrorCode};

/// Build an `InvalidInput` error for a rejected path component.
fn reject(operation: &str, component: &str, reason: &str) -> AppError {
    AppError::new(
        ErrorCode::InvalidInput,
        format!("Rejected unsafe path component '{}': {}", component, reason),
        operation,
    )
    .with_detail("component", component)
    .with_detail("reason", reason)
}

/// Validate a single untrusted *filename* (no path separators allowed).
///
/// Returns the filename unchanged when it is a plain, safe file name. Rejects
/// empty values, `.`/`..`, anything containing a path separator (`/` or `\`),
/// absolute paths, Windows drive prefixes (`C:`), and UNC-style leading
/// separators.
fn validate_filename(operation: &str, filename: &str) -> Result<(), AppError> {
    if filename.is_empty() {
        return Err(reject(operation, filename, "empty file name"));
    }
    if filename == "." || filename == ".." {
        return Err(reject(operation, filename, "current/parent directory reference"));
    }
    if filename.contains('/') || filename.contains('\\') {
        return Err(reject(operation, filename, "file name must not contain a path separator"));
    }
    // A drive-relative form like "C:foo" has a colon in the prefix; reject any
    // colon to be safe (also covers NTFS alternate data streams "file:stream").
    if filename.contains(':') {
        return Err(reject(operation, filename, "file name must not contain a drive or stream prefix"));
    }
    // Defense-in-depth: there should be exactly one normal component.
    let mut comps = Path::new(filename).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) => Ok(()),
        _ => Err(reject(operation, filename, "file name did not resolve to a single normal component")),
    }
}

/// Validate an untrusted *subdirectory* which may contain nested path segments
/// (e.g. `flux/text_encoders`), rejecting any traversal/absolute/drive segment.
fn validate_subdirectory(operation: &str, subdirectory: &str) -> Result<(), AppError> {
    if subdirectory.is_empty() {
        return Err(reject(operation, subdirectory, "empty subdirectory"));
    }
    if subdirectory.contains(':') {
        return Err(reject(operation, subdirectory, "subdirectory must not contain a drive or stream prefix"));
    }

    let path = Path::new(subdirectory);
    for component in path.components() {
        match component {
            Component::Normal(_) => {}
            Component::CurDir => {
                // "./foo" — harmless but reject to keep inputs canonical.
                return Err(reject(operation, subdirectory, "subdirectory must not contain '.' segments"));
            }
            Component::ParentDir => {
                return Err(reject(operation, subdirectory, "subdirectory must not contain '..' segments"));
            }
            Component::RootDir => {
                return Err(reject(operation, subdirectory, "subdirectory must not be absolute"));
            }
            Component::Prefix(_) => {
                return Err(reject(operation, subdirectory, "subdirectory must not contain a drive/UNC prefix"));
            }
        }
    }
    Ok(())
}

/// Lexically collapse a path's `.`/`..` segments without touching the
/// filesystem. Used to assert post-join containment.
fn lexical_normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                // Only pop a previously-pushed normal segment. We never pop the
                // base prefix/root, which is what guarantees containment.
                if matches!(
                    out.components().last(),
                    Some(Component::Normal(_))
                ) {
                    out.pop();
                } else {
                    out.push(Component::ParentDir.as_os_str());
                }
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Join an untrusted `filename` onto `base`, returning the path only if it
/// stays inside `base`. The filename must be a single, separator-free segment.
pub fn safe_join_filename(
    operation: &str,
    base: &Path,
    filename: &str,
) -> Result<PathBuf, AppError> {
    validate_filename(operation, filename)?;
    let joined = base.join(filename);
    assert_contained(operation, base, &joined)?;
    Ok(joined)
}

/// Join an untrusted `subdirectory` (possibly nested) and then an untrusted
/// `filename` onto `base`, returning the path only if it stays inside `base`.
pub fn safe_join_subdir_filename(
    operation: &str,
    base: &Path,
    subdirectory: &str,
    filename: &str,
) -> Result<PathBuf, AppError> {
    validate_subdirectory(operation, subdirectory)?;
    validate_filename(operation, filename)?;
    let joined = base.join(subdirectory).join(filename);
    assert_contained(operation, base, &joined)?;
    Ok(joined)
}

/// Join an untrusted `subdirectory` (possibly nested) onto `base`, returning
/// the directory path only if it stays inside `base`.
pub fn safe_join_subdir(
    operation: &str,
    base: &Path,
    subdirectory: &str,
) -> Result<PathBuf, AppError> {
    validate_subdirectory(operation, subdirectory)?;
    let joined = base.join(subdirectory);
    assert_contained(operation, base, &joined)?;
    Ok(joined)
}

/// Final lexical containment assertion: after collapsing `.`/`..`, the joined
/// path must still start with the (lexically normalized) base.
fn assert_contained(operation: &str, base: &Path, joined: &Path) -> Result<(), AppError> {
    let norm_base = lexical_normalize(base);
    let norm_joined = lexical_normalize(joined);
    if norm_joined.starts_with(&norm_base) {
        Ok(())
    } else {
        Err(AppError::new(
            ErrorCode::InvalidInput,
            "Resolved path escapes the permitted base directory".to_string(),
            operation,
        )
        .with_detail("base", norm_base.to_string_lossy().to_string())
        .with_detail("resolved", norm_joined.to_string_lossy().to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> PathBuf {
        PathBuf::from("C:\\data\\models")
    }

    #[test]
    fn accepts_plain_filename() {
        let p = safe_join_filename("test", &base(), "model.safetensors").unwrap();
        assert!(p.ends_with("model.safetensors"));
    }

    #[test]
    fn accepts_nested_subdir() {
        let p = safe_join_subdir_filename("test", &base(), "flux/text_encoders", "t5.safetensors")
            .unwrap();
        assert!(p.ends_with("t5.safetensors"));
        assert!(lexical_normalize(&p).starts_with(lexical_normalize(&base())));
    }

    #[test]
    fn rejects_parent_in_filename() {
        assert!(safe_join_filename("test", &base(), "..").is_err());
        assert!(safe_join_filename("test", &base(), "../evil").is_err());
        assert!(safe_join_filename("test", &base(), "..\\evil").is_err());
    }

    #[test]
    fn rejects_separator_in_filename() {
        assert!(safe_join_filename("test", &base(), "sub/file.bin").is_err());
        assert!(safe_join_filename("test", &base(), "sub\\file.bin").is_err());
    }

    #[test]
    fn rejects_absolute_and_drive() {
        assert!(safe_join_filename("test", &base(), "C:\\Windows\\system.ini").is_err());
        assert!(safe_join_subdir("test", &base(), "/etc").is_err());
        assert!(safe_join_subdir("test", &base(), "C:\\Windows").is_err());
        assert!(safe_join_subdir("test", &base(), "\\\\server\\share").is_err());
    }

    #[test]
    fn rejects_parent_in_subdir() {
        assert!(safe_join_subdir("test", &base(), "..").is_err());
        assert!(safe_join_subdir("test", &base(), "a/../../b").is_err());
        assert!(safe_join_subdir_filename("test", &base(), "..\\..", "x").is_err());
    }

    #[test]
    fn rejects_empty() {
        assert!(safe_join_filename("test", &base(), "").is_err());
        assert!(safe_join_subdir("test", &base(), "").is_err());
    }
}
