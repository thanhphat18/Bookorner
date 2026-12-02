use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
};

use zip::{
    CompressionMethod, ZipArchive, ZipWriter, read::ZipReadOptions, write::SimpleFileOptions,
};

use super::{DATABASE, Result, invalid};

const MAX_ENTRIES: usize = 100_000;
const MAX_EXPANDED_BYTES: u64 = 16 * 1024 * 1024 * 1024;
const MAX_ARCHIVE_BYTES: u64 = MAX_EXPANDED_BYTES + 512 * 1024 * 1024;

pub(super) fn safe_relative(path: &str) -> bool {
    path.len() <= 1024
        && path.split('/').count() <= 32
        && !path.contains(['\\', ':'])
        && !path.chars().any(char::is_control)
        && path.split('/').all(|part| !matches!(part, "" | "." | ".."))
}

pub(super) fn write(file: &mut File, snapshot: &Path, covers: &Path) -> Result<()> {
    let mut zip = ZipWriter::new(file);
    let files = files_under(covers)?;
    if files.len() >= MAX_ENTRIES {
        return Err(invalid("The cover folder has too many files for a Bookorner backup.").into());
    }
    let mut expanded = 0;
    for (name, path) in std::iter::once((DATABASE.to_owned(), snapshot.to_path_buf())).chain(
        files
            .into_iter()
            .map(|(name, path)| (format!("covers/{name}"), path)),
    ) {
        let mut input = File::open(path)?;
        let size = input.metadata()?.len();
        expanded = check_size(expanded, size)?;
        let method = if name == DATABASE {
            CompressionMethod::Deflated
        } else {
            CompressionMethod::Stored
        };
        zip.start_file(
            name,
            SimpleFileOptions::default()
                .compression_method(method)
                .large_file(size >= u32::MAX as u64),
        )?;
        io::copy(&mut input, &mut zip)?;
    }
    zip.finish()?.sync_all()?;
    Ok(())
}

pub(super) fn extract(source: &Path, staging: &Path) -> Result<()> {
    let metadata = fs::metadata(source)?;
    if !metadata.is_file() || metadata.len() > MAX_ARCHIVE_BYTES {
        return Err(invalid("Choose a regular ZIP file within the supported backup size.").into());
    }
    let mut zip = ZipArchive::new(File::open(source)?)?;
    if zip.len() > MAX_ENTRIES {
        return Err(invalid("The backup has too many entries.").into());
    }
    if zip.has_duplicate_names() || zip.has_overlapping_entries()? {
        return Err(invalid("The backup contains duplicate or overlapping entries.").into());
    }
    fs::create_dir(staging.join("covers"))?;
    let mut names = HashSet::new();
    let mut expanded = 0;
    for index in 0..zip.len() {
        let mut entry = zip.by_index_with_options(
            index,
            ZipReadOptions::new().enforce_header_consistency(true),
        )?;
        let name = std::str::from_utf8(entry.name_raw())?;
        let directory = entry.is_dir();
        let name = if directory {
            name.strip_suffix('/').unwrap_or(name)
        } else {
            name
        };
        let kind = entry.unix_mode().unwrap_or(0) & 0o170000;
        if !safe_relative(name)
            || !(name.starts_with("covers/")
                || name == "covers" && directory
                || name == DATABASE && !directory)
            || !names.insert(name.to_owned())
            || entry.encrypted()
            || !matches!(
                (directory, kind),
                (_, 0) | (true, 0o040000) | (false, 0o100000)
            )
        {
            return Err(
                invalid("The backup contains an unsafe, duplicate, or unsupported entry.").into(),
            );
        }
        let target = staging.join(name);
        let size = entry.size();
        if directory {
            if size != 0 {
                return Err(invalid("The backup contains an invalid directory entry.").into());
            }
            fs::create_dir_all(target)?;
        } else {
            expanded = check_size(expanded, size)?;
            fs::create_dir_all(target.parent().expect("staged parent"))?;
            let mut file = File::options().write(true).create_new(true).open(target)?;
            // Reading to EOF checks the ZIP CRC. Bound reads even when the declared size is false.
            if io::copy(&mut (&mut entry).take(size + 1), &mut file)? != size {
                return Err(invalid("The backup entry size does not match its contents.").into());
            }
            file.sync_all()?;
        }
    }
    if !names.contains(DATABASE) {
        return Err(invalid("The backup is missing bookorner.db.").into());
    }
    sync_tree(staging)?;
    Ok(())
}

fn check_size(total: u64, size: u64) -> Result<u64> {
    total
        .checked_add(size)
        .filter(|size| *size <= MAX_EXPANDED_BYTES)
        .ok_or_else(|| invalid("The backup exceeds the 16 GiB expanded size limit.").into())
}

pub(super) fn sync_tree(directory: &Path) -> io::Result<()> {
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            sync_tree(&entry.path())?;
        }
    }
    File::open(directory)?.sync_all()
}

pub(super) fn files_under(root: &Path) -> io::Result<Vec<(String, PathBuf)>> {
    if !exists_as(root, true)? {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let mut folders = vec![root.to_path_buf()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            let path = entry.path();
            let relative = path.strip_prefix(root).expect("cover path inside root");
            let name = relative
                .to_str()
                .filter(|name| safe_relative(name))
                .ok_or_else(|| invalid("The cover folder contains an unsafe filename."))?;
            if kind.is_dir() {
                folders.push(path);
            } else if kind.is_file() {
                files.push((name.to_owned(), path));
            } else {
                return Err(invalid("The cover folder contains a link or special file."));
            }
        }
    }
    files.sort_unstable();
    Ok(files)
}

pub(super) fn exists_as(path: &Path, directory: bool) -> io::Result<bool> {
    match path.symlink_metadata() {
        Ok(metadata) if (directory && metadata.is_dir()) || (!directory && metadata.is_file()) => {
            Ok(true)
        }
        Ok(_) => Err(invalid(
            "An unexpected file or link occupies a Bookorner data path.",
        )),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}
