//! The tools and their arguments, as in `src/McpTools.cs`: each argument is the source of both the
//! input schema and the validation.

use std::sync::Arc;

use rmcp::model::{Tool, ToolAnnotations};
use serde_json::{Map, Value, json};

const KINDS: &[&str] = &[
    "dham",
    "kedar",
    "prayag",
    "temple",
    "peak",
    "lake",
    "village",
    "math",
    "cave",
    "tapasthali",
    "devta",
    "glacier",
    "shared",
];
const GROUPS: &[&str] = &[
    "devta", "parv", "jagar", "jeevan", "tapas", "yatra", "katha",
];
const MOODS: &[&str] = &[
    "brahma", "dawn", "day", "dusk", "night", "diya", "walk", "mountain", "river", "silence",
];

#[derive(Clone, Copy)]
enum Kind {
    /// At most this many characters.
    Text(usize),
    Choice(&'static [&'static str]),
    /// From the first to the second, inclusive.
    Whole(i64, i64),
}

#[derive(Clone, Copy)]
enum Preset {
    Text(&'static str),
    Whole(i64),
}

#[derive(Clone, Copy)]
struct Argument {
    name: &'static str,
    kind: Kind,
    description: &'static str,
    required: bool,
    preset: Option<Preset>,
}

impl Argument {
    const fn new(name: &'static str, kind: Kind, description: &'static str) -> Self {
        Self {
            name,
            kind,
            description,
            required: false,
            preset: None,
        }
    }

    const fn preset(mut self, preset: Preset) -> Self {
        self.preset = Some(preset);
        self
    }

    const fn required(mut self) -> Self {
        self.required = true;
        self
    }

    fn schema(&self) -> Value {
        let mut schema = Map::new();
        let kind = match self.kind {
            Kind::Whole(..) => "integer",
            Kind::Text(_) | Kind::Choice(_) => "string",
        };
        schema.insert("type".into(), kind.into());
        schema.insert("description".into(), self.description.into());
        match self.kind {
            Kind::Text(max) => {
                schema.insert("maxLength".into(), max.into());
            }
            Kind::Choice(choices) => {
                schema.insert("enum".into(), choices.into());
            }
            Kind::Whole(minimum, maximum) => {
                schema.insert("minimum".into(), minimum.into());
                schema.insert("maximum".into(), maximum.into());
            }
        }
        match self.preset {
            Some(Preset::Text(text)) => {
                schema.insert("default".into(), text.into());
            }
            Some(Preset::Whole(number)) => {
                schema.insert("default".into(), number.into());
            }
            None => {}
        }
        schema.into()
    }

    fn check(&self, value: &Value) -> Result<Value, String> {
        let name = self.name;
        if let Kind::Whole(minimum, maximum) = self.kind {
            let not_whole = || format!("'{name}' must be an integer.");
            let number = match value {
                Value::Number(number) => number
                    .as_i64()
                    .map(i128::from)
                    .or_else(|| number.as_u64().map(i128::from))
                    // Like the C# server, 5.0 counts as a whole number.
                    .or_else(|| {
                        let real = number.as_f64()?;
                        (real.abs() < 1e12 && real.fract() == 0.0).then_some(real as i128)
                    }),
                _ => None,
            }
            .ok_or_else(not_whole)?;
            if number < minimum.into() || number > maximum.into() {
                return Err(format!("'{name}' must be from {minimum} to {maximum}."));
            }
            return Ok((number as i64).into());
        }
        let text = value
            .as_str()
            .ok_or_else(|| format!("'{name}' must be a string."))?;
        match self.kind {
            Kind::Choice(choices) if !choices.contains(&text) => {
                Err(format!("'{name}' must be one of: {}.", choices.join(", ")))
            }
            // UTF-16 units, as .NET counts them.
            Kind::Text(max) if text.encode_utf16().count() > max => {
                Err(format!("'{name}' must be at most {max} characters."))
            }
            _ => Ok(text.into()),
        }
    }
}

const LANG: Argument = Argument::new(
    "lang",
    Kind::Choice(&["en", "hi", "hl"]),
    "en (English, default), hi (Hindi) or hl (Hinglish).",
)
.preset(Preset::Text("en"));
const MINUTES: Argument = Argument::new(
    "minutes",
    Kind::Whole(1, 1440),
    "How long, 1 to 1440 (default 60).",
)
.preset(Preset::Whole(60));
const LIMIT: Argument = Argument::new(
    "limit",
    Kind::Whole(1, 50),
    "Most results to return (default 10).",
)
.preset(Preset::Whole(10));
const ID: Argument = Argument::new(
    "id",
    Kind::Text(64),
    "Place id, for example kedarnath (see search_places).",
)
.required();
const QUERY: Argument = Argument::new(
    "query",
    Kind::Text(100),
    "Words to find, in English or Hindi.",
);

pub(crate) struct Spec {
    pub name: &'static str,
    title: &'static str,
    description: &'static str,
    read_only: bool,
    idempotent: bool,
    arguments: &'static [Argument],
}

const fn spec(name: &'static str, title: &'static str, description: &'static str) -> Spec {
    Spec {
        name,
        title,
        description,
        read_only: false,
        idempotent: false,
        arguments: &[],
    }
}

impl Spec {
    const fn read_only(mut self) -> Self {
        self.read_only = true;
        self
    }

    const fn idempotent(mut self) -> Self {
        self.idempotent = true;
        self
    }

    const fn with(mut self, arguments: &'static [Argument]) -> Self {
        self.arguments = arguments;
        self
    }

    fn definition(&self) -> Tool {
        let properties: Map<String, Value> = self
            .arguments
            .iter()
            .map(|argument| (argument.name.to_owned(), argument.schema()))
            .collect();
        let mut schema = Map::from_iter([
            ("type".to_owned(), json!("object")),
            ("properties".to_owned(), properties.into()),
            ("additionalProperties".to_owned(), json!(false)),
        ]);
        let required: Vec<&str> = self
            .arguments
            .iter()
            .filter(|argument| argument.required)
            .map(|argument| argument.name)
            .collect();
        if !required.is_empty() {
            schema.insert("required".into(), required.into());
        }
        Tool::new(self.name, self.description, Arc::new(schema))
            .with_title(self.title)
            .with_annotations(ToolAnnotations::from_raw(
                Some(self.title.into()),
                Some(self.read_only),
                Some(false),
                Some(self.idempotent),
                Some(false),
            ))
    }

    /// The validated arguments with defaults filled in; a null value counts as omitted.
    pub fn check(&self, given: &Map<String, Value>) -> Result<Values, String> {
        if let Some(unknown) = given
            .keys()
            .find(|key| self.arguments.iter().all(|a| a.name != key.as_str()))
        {
            let allowed: Vec<&str> = self.arguments.iter().map(|a| a.name).collect();
            let hint = if allowed.is_empty() {
                format!("{} takes none.", self.name)
            } else {
                format!("Allowed: {}.", allowed.join(", "))
            };
            return Err(format!("Unknown argument '{}'. {hint}", clip(unknown, 40)));
        }
        let mut values = Map::new();
        for argument in self.arguments {
            let value = match given.get(argument.name) {
                Some(value) if !value.is_null() => argument.check(value)?,
                _ if argument.required => {
                    return Err(format!("Missing required argument '{}'.", argument.name));
                }
                _ => match argument.preset {
                    Some(Preset::Text(text)) => text.into(),
                    Some(Preset::Whole(number)) => number.into(),
                    None => continue,
                },
            };
            values.insert(argument.name.to_owned(), value);
        }
        Ok(Values(values))
    }
}

/// Checked arguments.
pub(crate) struct Values(Map<String, Value>);

impl Values {
    pub fn text(&self, name: &str) -> Option<&str> {
        self.0.get(name)?.as_str()
    }

    pub fn whole(&self, name: &str) -> Option<i64> {
        self.0.get(name)?.as_i64()
    }
}

static TOOLS: &[Spec] = &[
    spec(
        "keep_awake",
        "Keep the laptop awake",
        "Stop this laptop from sleeping for a while, for example during a long task. Only the system is held: \
         the screen may turn off and lock as usual. Calling again replaces the hold.",
    )
    .with(&[MINUTES, Argument::new("reason", Kind::Text(200), "A few words on why.")]),
    spec("allow_sleep", "Allow sleep again", "Release this server's keep_awake hold.").idempotent(),
    spec(
        "awake_status",
        "Keep-awake status",
        "Whether this server is holding the laptop awake, until when, and the power source.",
    )
    .read_only()
    .idempotent(),
    spec(
        "search_places",
        "Search Himalayan places",
        "Find places in the guide: shrines, confluences, peaks, lakes, villages and more.",
    )
    .read_only()
    .idempotent()
    .with(&[
        QUERY,
        Argument::new("kind", Kind::Choice(KINDS), "Only this kind of place."),
        LIMIT,
        LANG,
    ]),
    spec(
        "get_place",
        "Read one place",
        "Everything the guide says about a place: tagged stories, practice, etiquette, season and links.",
    )
    .read_only()
    .idempotent()
    .with(&[ID, LANG]),
    spec(
        "list_routes",
        "Pilgrimage and walking routes",
        "All routes in the guide with their stops in order.",
    )
    .read_only()
    .idempotent()
    .with(&[LANG]),
    spec(
        "search_customs",
        "Search hill customs",
        "Customs, festivals and beliefs of the mountain people (at most 15 per call).",
    )
    .read_only()
    .idempotent()
    .with(&[
        QUERY,
        Argument::new("month", Kind::Whole(1, 12), "Month 1 to 12; includes year-round customs."),
        Argument::new("group", Kind::Choice(GROUPS), "Only this group."),
        LANG,
    ]),
    spec(
        "get_verse",
        "A verse for the moment",
        "One verse with its meaning and source. Without a mood, it suits the local time of day.",
    )
    .read_only()
    .with(&[
        Argument::new("mood", Kind::Choice(MOODS), "What the verse is for."),
        LANG,
    ]),
];

pub(crate) fn find(name: &str) -> Option<&'static Spec> {
    TOOLS.iter().find(|tool| tool.name == name)
}

pub(crate) fn definitions() -> Vec<Tool> {
    TOOLS.iter().map(Spec::definition).collect()
}

/// The first `max` characters, for quoting a caller's input back.
pub(crate) fn clip(text: &str, max: usize) -> &str {
    text.char_indices()
        .nth(max)
        .map_or(text, |(end, _)| &text[..end])
}
