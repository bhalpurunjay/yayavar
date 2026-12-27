using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

namespace Yayavar
{
    /// <summary>Answers the guide tools from the theme's content files (re-read when they change).</summary>
    internal sealed class McpContent
    {
        private const int MaxText = 2000;
        private const int MaxItems = 60;
        private const int MaxCustoms = 15;

        private readonly string _themes;
        private readonly Dictionary<string, Tuple<DateTime, long, object>> _cache = new Dictionary<string, Tuple<DateTime, long, object>>();
        private readonly Random _random = new Random();

        public McpContent(string webFolder)
        {
            _themes = Path.Combine(webFolder, "themes");
        }

        public Dictionary<string, object> SearchPlaces(string query, string kind, int limit, string lang)
        {
            string[] words = Words(query);
            var matches = Records("places")
                .Where(p => kind == null || Text(p, "kind") == kind)
                .Select(p => new { Record = p, Score = Score(words, Haystack(p, "id", "name"), Haystack(p, "region", "tagline", "kind"),
                    Haystack(p, "story", "practice", "etiquette", "season", "calendar", "traditions")) })
                .Where(m => m.Score > 0)
                .OrderByDescending(m => m.Score) // stable, so file order holds within a score
                .ToList();
            object[] places = matches.Take(limit).Select(m => (object)Pick(m.Record, lang, "id", "name", "region", "kind", "alt", "tagline")).ToArray();
            return new Dictionary<string, object> { { "total", matches.Count }, { "places", places } };
        }

        public Dictionary<string, object> Place(string id, string lang)
        {
            Dictionary<string, object> place = Records("places").FirstOrDefault(p => Text(p, "id") == id);
            if (place == null) throw new ToolException("No place with id '" + id + "'. Use search_places to find ids.");
            Dictionary<string, object> result = Pick(place, lang, place.Keys.ToArray());
            object[] story = result.ContainsKey("story") ? result["story"] as object[] : null;
            if (story != null)
                foreach (Dictionary<string, object> part in story.OfType<Dictionary<string, object>>()) Label(part, lang);
            result["routes"] = TryRecords("routes").Where(r => Stops(r).Contains(id)).Select(r => (object)Pick(r, lang, "id", "name")).ToArray();
            result["customs"] = TryRecords("customs").Where(c => Text(c, "place") == id).Select(c => (object)Pick(c, lang, "id", "name")).ToArray();
            return result;
        }

        public Dictionary<string, object> Routes(string lang)
        {
            Dictionary<string, object> names = new Dictionary<string, object>();
            foreach (Dictionary<string, object> place in TryRecords("places"))
                if (Text(place, "id") != null) names[Text(place, "id")] = JsonData.Get(place, "name");

            object[] routes = Records("routes").Take(MaxItems).Select(route =>
            {
                Dictionary<string, object> result = Pick(route, lang, "id", "name", "intro");
                result["stops"] = Stops(route).Take(MaxItems)
                    .Select(stop => (object)new Dictionary<string, object> { { "id", stop }, { "name", names.ContainsKey(stop) ? names[stop] : null } })
                    .ToArray();
                return (object)result;
            }).ToArray();
            return new Dictionary<string, object> { { "routes", routes } };
        }

        public Dictionary<string, object> SearchCustoms(string query, int? month, string group, string lang)
        {
            string[] words = Words(query);
            var matches = Records("customs")
                .Where(c => group == null || Text(c, "group") == group)
                .Where(c => month == null || InMonth(c, month.Value))
                .Select(c => new { Record = c, Score = Score(words, Haystack(c, "id", "name"), Haystack(c, "region", "belief", "when", "group"),
                    Haystack(c, "practice", "etiquette", "food")) })
                .Where(m => m.Score > 0)
                .OrderByDescending(m => m.Score)
                .ToList();
            object[] customs = matches.Take(MaxCustoms).Select(m =>
            {
                Dictionary<string, object> result = Pick(m.Record, lang, m.Record.Keys.ToArray());
                Label(result, lang);
                return (object)result;
            }).ToArray();
            return new Dictionary<string, object> { { "total", matches.Count }, { "shown", customs.Length }, { "customs", customs } };
        }

        public Dictionary<string, object> Verse(string mood, string lang)
        {
            string wanted = mood ?? TimeBand(DateTime.Now.TimeOfDay);
            List<Dictionary<string, object>> verses = Records("verses");
            List<Dictionary<string, object>> fitting = verses.Where(v => List(v, "moods").Contains(wanted)).ToList();
            if (fitting.Count == 0 && mood != null) throw new ToolException("No verse for the mood '" + mood + "' yet. Leave mood out for any verse.");
            if (fitting.Count == 0) fitting = verses;
            if (fitting.Count == 0) throw new ToolException("The verses file is empty.");
            Dictionary<string, object> verse = Pick(fitting[_random.Next(fitting.Count)], lang, "id", "deva", "roman", "meaning", "source", "url", "moods");
            verse["mood"] = wanted;
            return verse;
        }

        private static string TimeBand(TimeSpan time)
        {
            double hour = time.TotalHours;
            if (hour >= 3.5 && hour < 5.5) return "brahma";
            if (hour >= 5.5 && hour < 8) return "dawn";
            if (hour >= 8 && hour < 16.5) return "day";
            if (hour >= 16.5 && hour < 19) return "dusk";
            return "night";
        }

        // Says how far a belief can be trusted, so legend is never repeated as fact.
        private static void Label(Dictionary<string, object> record, string lang)
        {
            string[] names;
            switch (Text(record, "tag"))
            {
                case "shastra": names = new[] { "Scripture", "शास्त्र", "Shastra" }; break;
                case "katha": names = new[] { "Legend", "कथा", "Katha" }; break;
                case "lok": names = new[] { "Local belief", "लोक-मान्यता", "Lok-manyata" }; break;
                case "itihas": names = new[] { "History", "इतिहास", "Itihas" }; break;
                default: return;
            }
            record["tagLabel"] = names[lang == "hi" ? 1 : lang == "hl" ? 2 : 0];
        }

        // Copies fields into one language. Proper names keep both scripts.
        private static Dictionary<string, object> Pick(Dictionary<string, object> record, string lang, params string[] keys)
        {
            Dictionary<string, object> result = new Dictionary<string, object>();
            foreach (string key in keys)
            {
                object value;
                if (!record.TryGetValue(key, out value)) continue;
                if (key == "name") result[key] = value;
                else if (key == "alt") result["altitudeMetres"] = value;
                else result[key] = Localize(value, lang);
            }
            return result;
        }

        private static object Localize(object value, string lang)
        {
            string text = value as string;
            if (text != null) return text.Length > MaxText ? text.Substring(0, MaxText) + "…" : text;
            object[] list = value as object[];
            if (list != null) return list.Take(MaxItems).Select(item => Localize(item, lang)).ToArray();
            Dictionary<string, object> map = value as Dictionary<string, object>;
            if (map == null) return value;
            if (map.ContainsKey("en") || map.ContainsKey("hi"))
                return Localize(map.ContainsKey(lang) ? map[lang] : map.ContainsKey("en") ? map["en"] : map["hi"], lang);
            return Pick(map, lang, map.Keys.ToArray());
        }

        private static string Text(Dictionary<string, object> record, string key)
        {
            return JsonData.Get(record, key) as string;
        }

        private static string[] List(Dictionary<string, object> record, string key)
        {
            object[] list = JsonData.Get(record, key) as object[];
            return list == null ? new string[0] : list.OfType<string>().ToArray();
        }

        private static string[] Stops(Dictionary<string, object> route)
        {
            return List(route, "stops");
        }

        private static bool InMonth(Dictionary<string, object> custom, int month)
        {
            object[] months = JsonData.Get(custom, "months") as object[];
            return months == null || months.Length == 0 || months.OfType<int>().Contains(month);
        }

        private static string[] Words(string query)
        {
            return Normalize(query ?? "").Split((char[])null, StringSplitOptions.RemoveEmptyEntries).Take(10).ToArray();
        }

        private static string Haystack(Dictionary<string, object> record, params string[] keys)
        {
            StringBuilder text = new StringBuilder();
            foreach (string key in keys) Collect(JsonData.Get(record, key), text);
            return Normalize(text.ToString());
        }

        private static void Collect(object value, StringBuilder into)
        {
            string text = value as string;
            if (text != null) into.Append(text).Append(' ');
            object[] list = value as object[];
            if (list != null) foreach (object item in list) Collect(item, into);
            Dictionary<string, object> map = value as Dictionary<string, object>;
            if (map != null) foreach (object item in map.Values) Collect(item, into);
        }

        private static string Normalize(string text)
        {
            try { return text.Normalize(NormalizationForm.FormC).ToLowerInvariant(); }
            catch (ArgumentException) { return text.ToLowerInvariant(); } // unpaired surrogate
        }

        // 3: every word in the name; 2: in the name or summary; 1: anywhere; 0: no match.
        private static int Score(string[] words, string title, string summary, string body)
        {
            if (words.All(word => title.Contains(word))) return words.Length == 0 ? 1 : 3;
            if (words.All(word => title.Contains(word) || summary.Contains(word))) return 2;
            return words.All(word => title.Contains(word) || summary.Contains(word) || body.Contains(word)) ? 1 : 0;
        }

        private List<Dictionary<string, object>> TryRecords(string name)
        {
            try { return Records(name); }
            catch (ToolException) { return new List<Dictionary<string, object>>(); }
        }

        private List<Dictionary<string, object>> Records(string name)
        {
            string theme = ThemeFolder();
            string relative = null;
            try { relative = JsonData.Get(JsonData.Get(Read(Path.Combine(theme, "theme.json")), "content"), name) as string; }
            catch (ToolException) { }
            relative = relative ?? "content/" + name + ".json";

            string path = Path.GetFullPath(Path.Combine(theme, relative));
            string shown = "web/themes/" + Path.GetFileName(theme) + "/" + relative;
            if (!path.StartsWith(theme + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) || !File.Exists(path))
                throw new ToolException("The " + name + " content is not installed (missing " + shown + ").");
            object[] list = JsonData.Get(Read(path), name) as object[];
            if (list == null) throw new ToolException(shown + " has no \"" + name + "\" list.");
            return list.OfType<Dictionary<string, object>>().ToList();
        }

        // The first theme listed in themes/index.json, else the first folder with a theme.json.
        private string ThemeFolder()
        {
            List<string> ids = new List<string>();
            string index = Path.Combine(_themes, "index.json");
            if (File.Exists(index))
            {
                try
                {
                    object[] listed = JsonData.Get(Read(index), "themes") as object[] ?? new object[0];
                    ids.AddRange(listed.Select(theme => JsonData.Get(theme, "id") as string).Where(id => id != null && id != ".." && id.IndexOfAny(Path.GetInvalidFileNameChars()) < 0));
                }
                catch (ToolException) { }
            }
            if (Directory.Exists(_themes))
                ids.AddRange(Directory.GetDirectories(_themes).Select(folder => Path.GetFileName(folder)).OrderBy(id => id, StringComparer.OrdinalIgnoreCase));
            string found = ids.Select(id => Path.Combine(_themes, id)).FirstOrDefault(folder => File.Exists(Path.Combine(folder, "theme.json")));
            if (found == null) throw new ToolException("No theme is installed (web/themes has no theme.json).");
            return Path.GetFullPath(found);
        }

        private object Read(string path)
        {
            try
            {
                FileInfo file = new FileInfo(path);
                Tuple<DateTime, long, object> cached;
                if (_cache.TryGetValue(path, out cached) && cached.Item1 == file.LastWriteTimeUtc && cached.Item2 == file.Length) return cached.Item3;
                string json;
                using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (StreamReader reader = new StreamReader(stream, Encoding.UTF8))
                    json = reader.ReadToEnd();
                object parsed = JsonData.Serializer().DeserializeObject(json);
                _cache[path] = Tuple.Create(file.LastWriteTimeUtc, file.Length, parsed);
                return parsed;
            }
            catch (Exception ex)
            {
                // Parse errors quote the whole file, so keep only the start of the message.
                Log.Write("mcp: cannot read " + path + ": " + (ex.Message.Length > 160 ? ex.Message.Substring(0, 160) + "..." : ex.Message));
                throw new ToolException("Could not read " + Path.GetFileName(path) + " (it may be incomplete or being edited).");
            }
        }
    }
}
