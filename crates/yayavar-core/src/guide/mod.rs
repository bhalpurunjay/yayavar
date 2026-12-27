//! Answers the guide tools from theme content, ported from `src/McpContent.cs`.

use std::cmp::Reverse;
use std::collections::HashMap;

use jiff::civil::Time;
use serde_json::{Map, Value, json};
use unicode_normalization::UnicodeNormalization;

const MAX_TEXT: usize = 2000;
const MAX_ITEMS: usize = 60;
const MAX_CUSTOMS: usize = 15;
const MAX_WORDS: usize = 10;

pub type Record = Map<String, Value>;

/// The theme's content files.
pub trait Content {
    /// The objects in the theme's `name` list: `places`, `routes`, `customs` or `verses`.
    fn records(&self, name: &str) -> Result<Vec<Record>, GuideError>;
}

/// Something the caller can fix, worded for the caller.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{0}")]
pub struct GuideError(pub String);

pub fn search_places(
    content: &impl Content,
    query: Option<&str>,
    kind: Option<&str>,
    limit: usize,
    lang: &str,
) -> Result<Value, GuideError> {
    let places = content.records("places")?;
    let matches = ranked(
        places
            .iter()
            .filter(|place| kind.is_none_or(|kind| text(place, "kind") == Some(kind))),
        query,
        &["region", "tagline", "kind"],
        &[
            "story",
            "practice",
            "etiquette",
            "season",
            "calendar",
            "traditions",
        ],
    );
    let shown: Vec<Value> = matches
        .iter()
        .take(limit)
        .map(|place| {
            pick(
                place,
                lang,
                ["id", "name", "region", "kind", "alt", "tagline"],
            )
            .into()
        })
        .collect();
    Ok(json!({ "total": matches.len(), "places": shown }))
}

pub fn get_place(content: &impl Content, id: &str, lang: &str) -> Result<Value, GuideError> {
    let places = content.records("places")?;
    let place = places
        .iter()
        .find(|place| text(place, "id") == Some(id))
        .ok_or_else(|| {
            GuideError(format!(
                "No place with id '{id}'. Use search_places to find ids."
            ))
        })?;
    let mut result = pick_all(place, lang);
    if let Some(Value::Array(story)) = result.get_mut("story") {
        for part in story.iter_mut().filter_map(Value::as_object_mut) {
            label(part, lang);
        }
    }
    let routes = optional(content, "routes");
    let through = routes
        .iter()
        .filter(|route| strings(route, "stops").any(|stop| stop == id));
    result.insert("routes".into(), briefs(through, lang));
    let customs = optional(content, "customs");
    let local = customs
        .iter()
        .filter(|custom| text(custom, "place") == Some(id));
    result.insert("customs".into(), briefs(local, lang));
    Ok(result.into())
}

pub fn list_routes(content: &impl Content, lang: &str) -> Result<Value, GuideError> {
    let names: HashMap<String, Value> = optional(content, "places")
        .iter()
        .filter_map(|place| {
            let name = place.get("name").cloned().unwrap_or_default();
            Some((text(place, "id")?.to_owned(), name))
        })
        .collect();
    let routes: Vec<Value> = content
        .records("routes")?
        .iter()
        .take(MAX_ITEMS)
        .map(|route| {
            let mut result = pick(route, lang, ["id", "name", "intro"]);
            let stops = strings(route, "stops")
                .take(MAX_ITEMS)
                .map(|id| json!({ "id": id, "name": names.get(id) }))
                .collect();
            result.insert("stops".into(), stops);
            result.into()
        })
        .collect();
    Ok(json!({ "routes": routes }))
}

pub fn search_customs(
    content: &impl Content,
    query: Option<&str>,
    month: Option<i64>,
    group: Option<&str>,
    lang: &str,
) -> Result<Value, GuideError> {
    let customs = content.records("customs")?;
    let matches = ranked(
        customs
            .iter()
            .filter(|custom| group.is_none_or(|group| text(custom, "group") == Some(group)))
            .filter(|custom| month.is_none_or(|month| in_month(custom, month))),
        query,
        &["region", "belief", "when", "group"],
        &["practice", "etiquette", "food"],
    );
    let shown: Vec<Value> = matches
        .iter()
        .take(MAX_CUSTOMS)
        .map(|custom| {
            let mut result = pick_all(custom, lang);
            label(&mut result, lang);
            result.into()
        })
        .collect();
    Ok(json!({ "total": matches.len(), "shown": shown.len(), "customs": shown }))
}

/// Without a `mood`, one that suits the local `time` of day; `random` chooses among the fitting verses.
pub fn get_verse(
    content: &impl Content,
    mood: Option<&str>,
    lang: &str,
    time: Time,
    random: u64,
) -> Result<Value, GuideError> {
    let wanted = mood.unwrap_or_else(|| time_band(time));
    let verses = content.records("verses")?;
    let mut fitting: Vec<&Record> = verses
        .iter()
        .filter(|verse| strings(verse, "moods").any(|mood| mood == wanted))
        .collect();
    if fitting.is_empty() {
        if let Some(mood) = mood {
            return Err(GuideError(format!(
                "No verse for the mood '{mood}' yet. Leave mood out for any verse."
            )));
        }
        fitting = verses.iter().collect();
    }
    if fitting.is_empty() {
        return Err(GuideError("The verses file is empty.".into()));
    }
    let chosen = fitting[(random % fitting.len() as u64) as usize];
    let mut verse = pick(
        chosen,
        lang,
        ["id", "deva", "roman", "meaning", "source", "url", "moods"],
    );
    verse.insert("mood".into(), wanted.into());
    Ok(verse.into())
}

fn time_band(time: Time) -> &'static str {
    match i32::from(time.hour()) * 60 + i32::from(time.minute()) {
        210..330 => "brahma",
        330..480 => "dawn",
        480..990 => "day",
        990..1140 => "dusk",
        _ => "night",
    }
}

// Says how far a belief can be trusted, so legend is never repeated as fact.
fn label(record: &mut Record, lang: &str) {
    let names = match text(record, "tag") {
        Some("shastra") => ["Scripture", "शास्त्र", "Shastra"],
        Some("katha") => ["Legend", "कथा", "Katha"],
        Some("lok") => ["Local belief", "लोक-मान्यता", "Lok-manyata"],
        Some("itihas") => ["History", "इतिहास", "Itihas"],
        _ => return,
    };
    let name = match lang {
        "hi" => names[1],
        "hl" => names[2],
        _ => names[0],
    };
    record.insert("tagLabel".into(), name.into());
}

/// Copies fields into one language. Proper names keep both scripts.
fn pick<'a>(record: &Record, lang: &str, keys: impl IntoIterator<Item = &'a str>) -> Record {
    keys.into_iter()
        .filter_map(|key| {
            let value = record.get(key)?;
            Some(match key {
                "name" => (key.to_owned(), value.clone()),
                "alt" => ("altitudeMetres".to_owned(), value.clone()),
                _ => (key.to_owned(), localize(value, lang)),
            })
        })
        .collect()
}

fn pick_all(record: &Record, lang: &str) -> Record {
    pick(record, lang, record.keys().map(String::as_str))
}

fn briefs<'a>(records: impl Iterator<Item = &'a Record>, lang: &str) -> Value {
    records
        .map(|record| Value::from(pick(record, lang, ["id", "name"])))
        .collect()
}

fn localize(value: &Value, lang: &str) -> Value {
    match value {
        Value::String(text) => truncate(text).into(),
        Value::Array(items) => items
            .iter()
            .take(MAX_ITEMS)
            .map(|item| localize(item, lang))
            .collect(),
        Value::Object(map) if map.contains_key("en") || map.contains_key("hi") => {
            [lang, "en", "hi"]
                .into_iter()
                .find_map(|key| map.get(key))
                .map_or(Value::Null, |chosen| localize(chosen, lang))
        }
        Value::Object(map) => pick_all(map, lang).into(),
        other => other.clone(),
    }
}

/// At most [`MAX_TEXT`] UTF-16 units, as the C# server counts them.
fn truncate(text: &str) -> String {
    let mut units = 0;
    let cut = text.char_indices().find(|(_, c)| {
        units += c.len_utf16();
        units > MAX_TEXT
    });
    match cut {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_owned(),
    }
}

/// Records containing every query word, best first: in the name, then in the summary, then
/// anywhere. File order holds within a score.
fn ranked<'a>(
    records: impl Iterator<Item = &'a Record>,
    query: Option<&str>,
    summary: &[&str],
    body: &[&str],
) -> Vec<&'a Record> {
    let words: Vec<String> = normalize(query.unwrap_or_default())
        .split_whitespace()
        .take(MAX_WORDS)
        .map(str::to_owned)
        .collect();
    let mut matches: Vec<(u8, &Record)> = records
        .map(|record| {
            let fields = [
                haystack(record, &["id", "name"]),
                haystack(record, summary),
                haystack(record, body),
            ];
            (score(&words, &fields), record)
        })
        .filter(|(score, _)| *score > 0)
        .collect();
    matches.sort_by_key(|(score, _)| Reverse(*score));
    matches.into_iter().map(|(_, record)| record).collect()
}

// 3: every word in the name; 2: in the name or summary; 1: anywhere or no words; 0: no match.
fn score(words: &[String], [title, summary, body]: &[String; 3]) -> u8 {
    let found = |fields: &[&String]| {
        words
            .iter()
            .all(|word| fields.iter().any(|field| field.contains(word.as_str())))
    };
    if words.is_empty() {
        1
    } else if found(&[title]) {
        3
    } else if found(&[title, summary]) {
        2
    } else {
        u8::from(found(&[title, summary, body]))
    }
}

fn haystack(record: &Record, keys: &[&str]) -> String {
    let mut all = String::new();
    for value in keys.iter().filter_map(|key| record.get(*key)) {
        collect(value, &mut all);
    }
    normalize(&all)
}

fn collect(value: &Value, into: &mut String) {
    match value {
        Value::String(text) => {
            into.push_str(text);
            into.push(' ');
        }
        Value::Array(items) => items.iter().for_each(|item| collect(item, into)),
        Value::Object(map) => map.values().for_each(|item| collect(item, into)),
        _ => {}
    }
}

fn normalize(text: &str) -> String {
    text.nfc().collect::<String>().to_lowercase()
}

fn text<'a>(record: &'a Record, key: &str) -> Option<&'a str> {
    record.get(key).and_then(Value::as_str)
}

fn strings<'a>(record: &'a Record, key: &str) -> impl Iterator<Item = &'a str> {
    record
        .get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
}

fn in_month(custom: &Record, month: i64) -> bool {
    match custom.get("months").and_then(Value::as_array) {
        Some(months) if !months.is_empty() => months.iter().any(|m| m.as_i64() == Some(month)),
        _ => true,
    }
}

fn optional(content: &impl Content, name: &str) -> Vec<Record> {
    content.records(name).unwrap_or_default()
}
