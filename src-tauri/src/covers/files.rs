use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, ErrorKind, Write},
    path::{Component, Path, PathBuf},
};

use serde::Serialize;

use super::image_processor::{CoverError, ImageProcessor, ProcessedCover, content_hash};

const MANAGED: &str = "managed-v1";
const THUMBNAILS: &str = "thumbs";
const STAGING_PREFIX: &str = ".bookorner-cover-";
const STAGING_SUFFIX: &str = ".tmp";
const STAGING_RANDOM_LENGTH: usize = 6;

#[derive(Clone, Copy)]
pub(crate) struct CoverFiles<P>(pub(crate) P);

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CleanupReport {
    pub(crate) files_removed: u64,
    pub(crate) bytes_freed: u64,
    pub(crate) files_failed: u64,
}

impl<P: ImageProcessor> CoverFiles<P> {
    pub(crate) fn prepare(&self, root: &Path, source: &Path) -> Result<ProcessedCover, CoverError> {
        if !source.is_absolute() {
            return Err("Choose an image using the file picker.".into());
        }
        let source = source.canonicalize()?;
        for thumbnail in [false, true] {
            if let Some(managed) = managed_directory(root, thumbnail, false)? {
                if source.starts_with(managed.canonicalize()?) {
                    return Err("Choose an image outside Bookorner's managed cover folder.".into());
                }
            }
        }
        if !source.metadata()?.is_file() {
            return Err("Choose a regular image file.".into());
        }
        self.0.process(File::open(source)?)
    }

    pub(crate) fn relative_path(cover: &ProcessedCover) -> String {
        format!("{MANAGED}/{}", cover.filename)
    }

    pub(crate) fn publish(&self, root: &Path, cover: &ProcessedCover) -> io::Result<()> {
        fs::create_dir_all(root)?;
        let managed = managed_directory(root, false, true)?.expect("created managed directory");
        let thumbs = managed_directory(root, true, true)?.expect("created thumbnail directory");
        publish_file(&managed, &cover.filename, &cover.full)?;
        publish_file(&thumbs, &cover.filename, &cover.thumbnail)
    }

    pub(crate) fn remove_unreferenced(
        &self,
        root: &Path,
        references: &HashSet<String>,
        filename: Option<&str>,
    ) -> io::Result<CleanupReport> {
        let mut report = CleanupReport::default();
        let directories = [
            managed_directory(root, false, false)?,
            managed_directory(root, true, false)?,
        ];
        let mut candidates = Vec::new();
        for (directory, thumbnail) in directories.iter().zip([false, true]) {
            let Some(directory) = directory else { continue };
            if let Some(name) = filename {
                candidates.push((directory.join(name), thumbnail));
            } else {
                for entry in fs::read_dir(directory)? {
                    let entry = entry?;
                    if entry
                        .file_name()
                        .to_str()
                        .is_some_and(|name| is_managed_filename(name) || is_staging_file(name))
                    {
                        candidates.push((entry.path(), thumbnail));
                    }
                }
            }
        }

        for (path, thumbnail) in candidates {
            let name = path
                .file_name()
                .and_then(|name| name.to_str())
                .expect("managed filename");
            if references.contains(name) {
                continue;
            }
            let expected_hash = name
                .strip_suffix(".jpg")
                .and_then(|stem| stem.split_once('-'))
                .map(
                    |(full_hash, thumbnail_hash)| {
                        if thumbnail { thumbnail_hash } else { full_hash }
                    },
                );
            match remove_file(&path, expected_hash) {
                Ok(Some(bytes)) => {
                    report.files_removed += 1;
                    report.bytes_freed += bytes;
                }
                Ok(None) => {}
                Err(_) => report.files_failed += 1,
            }
        }
        Ok(report)
    }
}

pub(crate) fn referenced_filename(path: &str) -> Option<String> {
    let normalized = path.to_ascii_lowercase();
    let relative = normalized.strip_prefix("thumbs/").unwrap_or(&normalized);
    let filename = relative.strip_prefix(MANAGED)?.strip_prefix('/')?;
    is_managed_filename(filename).then(|| filename.to_owned())
}

pub(crate) fn resolved_filename(root: &Path, path: &str) -> Option<String> {
    let relative = Path::new(path);
    if !relative
        .components()
        .all(|part| matches!(part, Component::Normal(_)))
    {
        return None;
    }
    let covers = root.join("covers").canonicalize().ok()?;
    let resolved = covers.join(relative).canonicalize().ok()?;
    let resolved = resolved
        .strip_prefix(covers)
        .ok()?
        .to_str()?
        .replace('\\', "/");
    referenced_filename(&resolved)
}

fn is_staging_file(name: &str) -> bool {
    name.strip_prefix(STAGING_PREFIX)
        .and_then(|tail| tail.strip_suffix(STAGING_SUFFIX))
        .is_some_and(|tail| {
            tail.len() == STAGING_RANDOM_LENGTH
                && tail.bytes().all(|byte| byte.is_ascii_alphanumeric())
        })
}

fn is_managed_filename(name: &str) -> bool {
    let is_hash = |hash: &str| {
        hash.len() == 32
            && hash
                .bytes()
                .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
    };
    name.strip_suffix(".jpg")
        .and_then(|stem| stem.split_once('-'))
        .is_some_and(|(full, thumbnail)| is_hash(full) && is_hash(thumbnail))
}

fn managed_directory(root: &Path, thumbnail: bool, create: bool) -> io::Result<Option<PathBuf>> {
    let Some(covers) = directory(root, "covers", create)? else {
        return Ok(None);
    };
    let parent = if thumbnail {
        let Some(thumbs) = directory(&covers, THUMBNAILS, create)? else {
            return Ok(None);
        };
        thumbs
    } else {
        covers
    };
    directory(&parent, MANAGED, create)
}

fn directory(parent: &Path, name: &str, create: bool) -> io::Result<Option<PathBuf>> {
    let path = parent.join(name);
    if create {
        match fs::create_dir(&path) {
            Ok(()) => return Ok(Some(path)),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    match path.symlink_metadata() {
        Ok(metadata) if metadata.is_dir() => Ok(Some(path)),
        Ok(_) => Err(io::Error::other(
            "The managed cover folder is blocked by another file.",
        )),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn publish_file(directory: &Path, filename: &str, bytes: &[u8]) -> io::Result<()> {
    let target = directory.join(filename);
    match target.symlink_metadata() {
        Ok(metadata) if metadata.is_file() && fs::read(&target)? == bytes => return Ok(()),
        Ok(_) => {
            return Err(io::Error::other(
                "An unexpected file occupies the cover path.",
            ));
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    let mut temporary = tempfile::Builder::new()
        .prefix(STAGING_PREFIX)
        .suffix(STAGING_SUFFIX)
        .rand_bytes(STAGING_RANDOM_LENGTH)
        .tempfile_in(directory)?;
    temporary.write_all(bytes)?;
    temporary.as_file().sync_all()?;
    temporary
        .persist_noclobber(target)
        .map_err(|error| error.error)?;
    Ok(())
}

fn remove_file(path: &Path, expected_hash: Option<&str>) -> io::Result<Option<u64>> {
    match path.symlink_metadata() {
        Ok(metadata) if metadata.is_file() => {
            if let Some(expected) = expected_hash {
                if metadata.len() > 64 * 1024 * 1024 || content_hash(&fs::read(path)?) != expected {
                    return Ok(None);
                }
            }
            fs::remove_file(path)?;
            Ok(Some(metadata.len()))
        }
        Ok(_) => Ok(None),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}
