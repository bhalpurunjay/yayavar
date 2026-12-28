//! Finds the installed theme and reads its content, as `src/McpContent.cs` does.

use std::fs;
use std::path::PathBuf;

use serde_json::Value;
use yayavar_core::guide::{Content, GuideError, Record};

include!(concat!(env!("OUT_DIR"), "/themes.rs"));

/// Where the themes are read from. Files on disk are read on every call, so edits show at once.
#[derive(Debug, Clone)]
pub enum ThemeContent {
    /// A `web/themes` folder.
    Folder(PathBuf),
    /// The copy built into the program.
    BuiltIn,
}

impl ThemeContent {
    /// `web/themes` beside the executable when there is one, else the built-in copy.
    pub fn beside_exe() -> Self {
        std::env::current_exe()
            .ok()
            .and_then(|exe| Some(exe.parent()?.join("web").join("themes")))
            .filter(|themes| themes.is_dir())
            .map_or(Self::BuiltIn, Self::Folder)
    }

    fn exists(&self, path: &str) -> bool {
        match self {
            Self::Folder(themes) => themes.join(path).is_file(),
            Self::BuiltIn => BUILT_IN.iter().any(|(name, _)| *name == path),
        }
    }

    fn folders(&self) -> Vec<String> {
        match self {
            Self::Folder(themes) => fs::read_dir(themes)
                .into_iter()
                .flatten()
                .flatten()
                .filter(|entry| entry.path().is_dir())
                .filter_map(|entry| entry.file_name().into_string().ok())
                .collect(),
            Self::BuiltIn => BUILT_IN
                .iter()
                .filter_map(|(name, _)| Some(name.split_once('/')?.0.to_owned()))
                .collect(),
        }
    }

    fn json(&self, path: &str) -> Result<Value, GuideError> {
        let parse = |text: &str| {
            serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|e| e.to_string())
        };
        let parsed = match self {
            Self::Folder(themes) => fs::read_to_string(themes.join(path))
                .map_err(|e| e.to_string())
                .and_then(|text| parse(&text)),
            Self::BuiltIn => BUILT_IN
                .iter()
                .find(|(name, _)| *name == path)
                .ok_or_else(|| "not built in".to_owned())
                .and_then(|(_, text)| parse(text)),
        };
        parsed.map_err(|error| {
            let error: String = error.chars().take(160).collect();
            log::warn!("mcp: cannot read {path}: {error}");
            let file = path.rsplit('/').next().unwrap_or(path);
            GuideError(format!(
                "Could not read {file} (it may be incomplete or being edited)."
            ))
        })
    }

    /// The first theme listed in `index.json`, else the first folder with a `theme.json`.
    fn theme(&self) -> Result<String, GuideError> {
        let mut ids = Vec::new();
        if self.exists("index.json")
            && let Ok(index) = self.json("index.json")
            && let Some(listed) = index.get("themes").and_then(Value::as_array)
        {
            ids.extend(
                listed
                    .iter()
                    .filter_map(|theme| theme.get("id")?.as_str())
                    .filter(|id| is_folder_name(id))
                    .map(str::to_owned),
            );
        }
        let mut folders = self.folders();
        folders.sort_by_key(|folder| folder.to_uppercase());
        ids.extend(folders);
        ids.into_iter()
            .find(|id| self.exists(&format!("{id}/theme.json")))
            .ok_or_else(|| {
                GuideError("No theme is installed (web/themes has no theme.json).".into())
            })
    }
}

impl Content for ThemeContent {
    fn records(&self, name: &str) -> Result<Vec<Record>, GuideError> {
        let theme = self.theme()?;
        let relative = self
            .json(&format!("{theme}/theme.json"))
            .ok()
            .and_then(|settings| {
                settings
                    .get("content")?
                    .get(name)?
                    .as_str()
                    .map(str::to_owned)
            })
            .unwrap_or_else(|| format!("content/{name}.json"));
        let shown = format!("web/themes/{theme}/{relative}");
        let path = inside(&theme, &relative)
            .filter(|path| self.exists(path))
            .ok_or_else(|| {
                GuideError(format!(
                    "The {name} content is not installed (missing {shown})."
                ))
            })?;
        let mut file = self.json(&path)?;
        match file.get_mut(name).map(Value::take) {
            Some(Value::Array(list)) => Ok(list
                .into_iter()
                .filter_map(|item| match item {
                    Value::Object(record) => Some(record),
                    _ => None,
                })
                .collect()),
            _ => Err(GuideError(format!("{shown} has no \"{name}\" list."))),
        }
    }
}

fn is_folder_name(id: &str) -> bool {
    !matches!(id, "" | "." | "..")
        && !id
            .chars()
            .any(|c| c.is_control() || r#""<>|:*?\/"#.contains(c))
}

/// `relative` within the `theme` folder, or `None` if it leads anywhere else.
fn inside(theme: &str, relative: &str) -> Option<String> {
    let relative = relative.replace('\\', "/");
    if relative.starts_with('/') || relative.contains(':') {
        return None;
    }
    let mut parts = vec![theme];
    for part in relative.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            part => parts.push(part),
        }
    }
    (parts.len() > 1 && parts[0] == theme).then(|| parts.join("/"))
}

#[cfg(test)]
mod tests {
    use super::inside;

    #[test]
    fn content_paths_stay_inside_the_theme() {
        for (relative, expected) in [
            ("content/places.json", Some("himalaya/content/places.json")),
            (
                "./content\\places.json",
                Some("himalaya/content/places.json"),
            ),
            ("../himalaya/places.json", Some("himalaya/places.json")),
            ("../other/places.json", None),
            ("../../places.json", None),
            ("/etc/passwd", None),
            ("C:/places.json", None),
            (".", None),
        ] {
            assert_eq!(
                inside("himalaya", relative).as_deref(),
                expected,
                "{relative}"
            );
        }
    }
}
