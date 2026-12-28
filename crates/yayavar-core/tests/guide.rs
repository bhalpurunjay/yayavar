use std::collections::HashMap;

use jiff::civil::{Time, time};
use serde_json::{Value, json};
use yayavar_core::guide::{
    Content, GuideError, Record, get_place, get_verse, list_routes, search_customs, search_places,
};

struct Theme(HashMap<&'static str, Value>);

impl Content for Theme {
    fn records(&self, name: &str) -> Result<Vec<Record>, GuideError> {
        let list = self
            .0
            .get(name)
            .ok_or_else(|| GuideError(format!("The {name} content is not installed.")))?;
        Ok(list
            .as_array()
            .unwrap()
            .iter()
            .filter_map(Value::as_object)
            .cloned()
            .collect())
    }
}

fn theme() -> Theme {
    Theme(HashMap::from([
        (
            "places",
            json!([
                {
                    "id": "rudraprayag", "kind": "prayag", "name": { "en": "Rudraprayag", "hi": "रुद्रप्रयाग" },
                    "tagline": { "en": "On the road to Kedarnath" }
                },
                {
                    "id": "kedarnath", "kind": "dham", "name": { "en": "Kedarnath", "hi": "केदारनाथ" },
                    "alt": 3583, "region": { "en": "Garhwal", "hi": "गढ़वाल" },
                    "story": [
                        { "tag": "katha", "text": { "en": "Shiva as a bull", "hi": "बैल रूप में शिव" } },
                        "not an object"
                    ]
                },
                {
                    "id": "gaurikund", "kind": "temple", "name": "Gaurikund",
                    "practice": { "en": "Bathe before the walk to Kedarnath" }
                }
            ]),
        ),
        (
            "routes",
            json!([{ "id": "kedar-yatra", "name": "Kedar yatra", "stops": ["gaurikund", "kedarnath", 7, "lost"] }]),
        ),
        (
            "customs",
            json!([
                { "id": "harela", "name": "Harela", "place": "kedarnath", "group": "parv", "months": [7], "tag": "lok" },
                { "id": "jagar", "name": "Jagar", "group": "jagar", "months": [] },
                { "id": "phool", "name": "Phooldei", "group": "parv", "months": [3.0] }
            ]),
        ),
        (
            "verses",
            json!([
                { "id": "morning", "moods": ["dawn"], "meaning": { "en": "Wake", "hi": "जागो" }, "extra": 1 },
                { "id": "night", "moods": ["night", "diya"], "meaning": { "en": "Rest" } }
            ]),
        ),
    ]))
}

fn ids(value: &Value) -> Vec<&str> {
    value
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["id"].as_str().unwrap())
        .collect()
}

fn places(query: &str, kind: Option<&str>, limit: usize) -> Value {
    search_places(&theme(), Some(query), kind, limit, "en").unwrap()
}

#[test]
fn places_rank_by_name_then_summary_then_body() {
    let found = places("KEDARNATH", None, 10);
    assert_eq!(found["total"], 3);
    assert_eq!(
        ids(&found["places"]),
        ["kedarnath", "rudraprayag", "gaurikund"]
    );
    assert_eq!(
        found["places"][0],
        json!({
            "id": "kedarnath", "name": { "en": "Kedarnath", "hi": "केदारनाथ" }, "region": "Garhwal",
            "kind": "dham", "altitudeMetres": 3583
        })
    );
    // Every word must be found somewhere, and file order holds within a score.
    assert_eq!(
        ids(&places("walk kedarnath", None, 10)["places"]),
        ["gaurikund"]
    );
    assert_eq!(
        ids(&places(" ", None, 2)["places"]),
        ["rudraprayag", "kedarnath"]
    );
    assert_eq!(places("", Some("temple"), 10)["total"], 1);
    assert_eq!(
        places("everest", None, 10),
        json!({ "total": 0, "places": [] })
    );
}

#[test]
fn words_match_however_the_letters_are_composed() {
    let content = Theme(HashMap::from([(
        "places",
        json!([{ "id": "a", "name": "क\u{93c}िला" }]),
    )]));
    let found = search_places(&content, Some("\u{958}िला"), None, 10, "en").unwrap();
    assert_eq!(found["total"], 1);
}

#[test]
fn a_place_is_read_in_one_language_with_its_routes_and_customs() {
    let place = get_place(&theme(), "kedarnath", "hi").unwrap();
    assert_eq!(
        place,
        json!({
            "id": "kedarnath", "kind": "dham", "name": { "en": "Kedarnath", "hi": "केदारनाथ" },
            "altitudeMetres": 3583, "region": "गढ़वाल",
            "story": [{ "tag": "katha", "text": "बैल रूप में शिव", "tagLabel": "कथा" }, "not an object"],
            "routes": [{ "id": "kedar-yatra", "name": "Kedar yatra" }],
            "customs": [{ "id": "harela", "name": "Harela" }]
        })
    );
    // Hinglish falls back to English where there is none.
    assert_eq!(
        get_place(&theme(), "kedarnath", "hl").unwrap()["region"],
        "Garhwal"
    );
    assert_eq!(
        get_place(&theme(), "lhasa", "en"),
        Err(GuideError(
            "No place with id 'lhasa'. Use search_places to find ids.".into()
        ))
    );
}

#[test]
fn routes_name_their_stops() {
    let routes = list_routes(&theme(), "en").unwrap();
    assert_eq!(
        routes,
        json!({ "routes": [{
            "id": "kedar-yatra", "name": "Kedar yatra",
            "stops": [
                { "id": "gaurikund", "name": "Gaurikund" },
                { "id": "kedarnath", "name": { "en": "Kedarnath", "hi": "केदारनाथ" } },
                { "id": "lost", "name": null }
            ]
        }] })
    );
}

#[test]
fn customs_filter_by_month_and_group() {
    let found = search_customs(&theme(), None, Some(3), None, "hl").unwrap();
    // Only Jagar is year-round; March written as 3.0 is not a month number.
    assert_eq!(ids(&found["customs"]), ["jagar"]);

    let found = search_customs(&theme(), None, Some(7), Some("parv"), "hl").unwrap();
    assert_eq!(found["total"], 1);
    assert_eq!(found["shown"], 1);
    assert_eq!(found["customs"][0]["tagLabel"], "Lok-manyata");
}

#[test]
fn results_are_capped() {
    let long = "क".repeat(1999) + "🙏end";
    let customs: Vec<Value> = (0..20)
        .map(|i| json!({ "id": i.to_string(), "belief": &long, "food": (0..70).collect::<Vec<_>>() }))
        .collect();
    let content = Theme(HashMap::from([("customs", Value::from(customs))]));
    let found = search_customs(&content, None, None, None, "en").unwrap();
    assert_eq!((&found["total"], &found["shown"]), (&json!(20), &json!(15)));
    // 2000 UTF-16 units, without splitting the surrogate pair that starts at the last one.
    assert_eq!(found["customs"][0]["belief"], "क".repeat(1999) + "…");
    assert_eq!(found["customs"][0]["food"].as_array().unwrap().len(), 60);
}

fn verse(mood: Option<&str>, at: Time) -> Result<Value, GuideError> {
    get_verse(&theme(), mood, "en", at, 1)
}

#[test]
fn a_verse_suits_the_time_of_day_unless_a_mood_is_given() {
    assert_eq!(
        verse(None, time(5, 30, 0, 0)).unwrap(),
        json!({ "id": "morning", "meaning": "Wake", "moods": ["dawn"], "mood": "dawn" })
    );
    for (at, mood) in [
        (time(3, 29, 59, 0), "night"),
        (time(3, 30, 0, 0), "brahma"),
        (time(8, 0, 0, 0), "day"),
        (time(16, 30, 0, 0), "dusk"),
        (time(19, 0, 0, 0), "night"),
    ] {
        assert_eq!(verse(None, at).unwrap()["mood"], mood, "{at}");
    }
    // No verse for brahma muhurta: any verse, keeping the mood that was wanted.
    assert_eq!(verse(None, time(4, 0, 0, 0)).unwrap()["id"], "night");
    assert_eq!(
        verse(Some("river"), time(4, 0, 0, 0)),
        Err(GuideError(
            "No verse for the mood 'river' yet. Leave mood out for any verse.".into()
        ))
    );
}

#[test]
fn missing_content_is_reported() {
    let content = Theme(HashMap::from([("verses", json!([]))]));
    assert_eq!(
        list_routes(&content, "en").unwrap_err().0,
        "The routes content is not installed."
    );
    assert_eq!(
        get_verse(&content, None, "en", time(12, 0, 0, 0), 0)
            .unwrap_err()
            .0,
        "The verses file is empty."
    );
}
