//! Builds the theme content into the server, for installs without a `web` folder beside them.

use std::fmt::Write as _;
use std::path::{Path, PathBuf};
use std::{env, fs};

fn main() {
    let themes =
        Path::new(&env::var("CARGO_MANIFEST_DIR").expect("set by cargo")).join("../../web/themes");
    println!("cargo::rerun-if-changed={}", themes.display());

    let mut files = vec![themes.join("index.json")];
    for theme in entries(&themes).into_iter().filter(|path| path.is_dir()) {
        files.push(theme.join("theme.json"));
        files.extend(
            entries(&theme.join("content"))
                .into_iter()
                .filter(|path| path.extension().is_some_and(|x| x == "json")),
        );
    }

    let mut table = String::from("static BUILT_IN: &[(&str, &str)] = &[\n");
    for file in files.iter().filter(|path| path.is_file()) {
        let name = file
            .strip_prefix(&themes)
            .expect("inside themes")
            .components()
            .map(|part| part.as_os_str().to_string_lossy())
            .collect::<Vec<_>>()
            .join("/");
        writeln!(table, "    ({name:?}, include_str!({file:?})),").expect("writes to a String");
    }
    table.push_str("];\n");
    let out = Path::new(&env::var("OUT_DIR").expect("set by cargo")).join("themes.rs");
    fs::write(out, table).expect("OUT_DIR is writable");
}

fn entries(folder: &Path) -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .collect();
    paths.sort();
    paths
}
