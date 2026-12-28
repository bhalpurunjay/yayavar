# Theme content

A theme is a folder in `web/themes/<id>/` listed in `web/themes/index.json`. Check it with
`node tools/check-content.js <id>`. `{en,hi,hl}` means English, Hindi (Devanagari) and Hinglish.

## `theme.json`

`id`, `name` and `tagline` (`{en,hi,hl}`), `content` (the files below, by name), `terrain`, `home`
(`lat`, `lon`, `place`) and `effects`.

## `content/places.json`

```
{ "places": [ {
  "id", "name": {en,hi}, "region": {en,hi,hl}, "lat", "lon", "alt",        // metres
  "altNote"?: {en,hi,hl},
  "kind": "dham|kedar|prayag|temple|peak|lake|village|math|cave|tapasthali|devta|glacier|shared",
  "tagline": {en,hi,hl},
  "story": [ { "tag": "shastra|katha|lok|itihas", "text": {en,hi,hl} } ],
  "practice": [ {en,hi,hl} ], "etiquette": [ {en,hi,hl} ], "season": {en,hi,hl}, "calendar"?: {en,hi,hl},
  "traditions"?: [ { "who": {en,hi,hl}, "belief": {en,hi,hl} } ],
  "links": [ { "label", "url" } ]
} ] }
```

## `content/routes.json`

`{ "routes": [ { "id", "name": {en,hi,hl}, "intro": {en,hi,hl}, "color": "#rrggbb", "stops": ["placeId"] } ] }`

## `content/customs.json`

```
{ "customs": [ {
  "id", "name": {en,hi}, "region": {en,hi,hl}, "group": "devta|parv|jagar|jeevan|tapas|yatra|katha",
  "months": [1..12],            // [] means all year
  "when": {en,hi,hl}, "tag": "shastra|katha|lok|itihas",
  "belief": {en,hi,hl}, "practice": {en,hi,hl}, "etiquette": {en,hi,hl}, "food"?: {en,hi,hl},
  "place"?: "placeId", "links": [ { "label", "url" } ]
} ] }
```

## `content/verses.json`

`{ "verses": [ { "id", "deva", "roman", "meaning": {en,hi,hl}, "source": {en,hi,hl}, "url", "moods": [...] } ] }`
Moods: `brahma dawn day dusk night diya walk mountain river silence`. Verify Sanskrit against a published text.

## `content/seasons.json`

- `winterSeats`: `{ "shrine": "placeId", "seat": {en,hi,hl}, "seatPlace"?, "months": [], "text": {en,hi,hl}, "tag" }`
- `tithi`: notes keyed `"1"`..`"30"` (1–15 Shukla with 15 Purnima; 16–30 Krishna with 30 Amavasya)
- `notes`: `{ "months": [], "text": {en,hi,hl} }`

## `media/media.json`

```
{ "photos": [ { "id", "file": "media/photos/x.jpg", "title", "place"?, "custom"?, "times": ["brahma|dawn|day|dusk|night"],
                "focal": [x, y], "water"?: true|false, "caption"?: {en,hi,hl},
                "author", "license", "licenseUrl", "sourceUrl", "changes" } ],
  "art":    [ { ...same fields, "subject": {en,hi,hl} } ] }
```
Paths are relative to the theme folder; `focal` is the subject's position from 0 to 1. `custom` (a custom's id)
puts the picture on that custom's card; other cards may use a picture with the same `place`.

The darshan (home) view uses two optional keys:

- `water`: `true` for lakes, rivers and peaks, whose foot it mirrors in still water; `false` for temples, towns,
  courtyards and crowds, which stand above a stone ghat instead (mirrored, they would look flooded). Defaults to
  `true`.
- `caption`: a short headline shown instead of the place name, or for a photo without a `place` instead of its
  `title` (which is usually English only).

## `content/ui-<view>.json`

Theme words for one view (`ui-darshan`, `ui-yatra`, `ui-lok`, `ui-aaj`): `{ "key": {en,hi,hl} }`. A view still
works without its file. `ui-lok.json` also has:

- `calendar`: 12 entries, January first, each `{ "lunar", "season", "line" }` (all `{en,hi,hl}`), for the
  twelve-month scroll
- `chapter.<group>`: a line introducing that group of customs
- `heading.<section>`: `{ "hi" }`, the Devanagari heading of a detail-sheet section
