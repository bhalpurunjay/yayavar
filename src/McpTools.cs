using System;
using System.Collections.Generic;
using System.Linq;

namespace Yayavar
{
    /// <summary>Something the calling model can fix; reported in the tool result with isError.</summary>
    internal sealed class ToolException : Exception
    {
        public ToolException(string message) : base(message) { }
    }

    /// <summary>One tool argument: the source of both the input schema and the validation.</summary>
    internal sealed class Argument
    {
        public string Name;
        public string Type;
        public string Description;
        public bool Required;
        public string[] Choices;
        public int Minimum;
        public int Maximum;
        public int MaxLength;
        public object Default;

        public static Argument Text(string name, string description, int maxLength)
        {
            return new Argument { Name = name, Type = "string", Description = description, MaxLength = maxLength };
        }

        public static Argument Choice(string name, string description, string[] choices)
        {
            return new Argument { Name = name, Type = "string", Description = description, Choices = choices };
        }

        public static Argument Whole(string name, string description, int minimum, int maximum)
        {
            return new Argument { Name = name, Type = "integer", Description = description, Minimum = minimum, Maximum = maximum };
        }

        public Dictionary<string, object> Schema()
        {
            Dictionary<string, object> schema = new Dictionary<string, object> { { "type", Type }, { "description", Description } };
            if (Choices != null) schema["enum"] = Choices;
            if (MaxLength > 0) schema["maxLength"] = MaxLength;
            if (Type == "integer") { schema["minimum"] = Minimum; schema["maximum"] = Maximum; }
            if (Default != null) schema["default"] = Default;
            return schema;
        }

        public object Check(object value)
        {
            if (Type == "integer")
            {
                decimal number;
                if (value is int || value is long || value is decimal) number = Convert.ToDecimal(value);
                else if (value is double && Math.Abs((double)value) < 1e12) number = (decimal)(double)value;
                else throw new ToolException("'" + Name + "' must be an integer.");
                if (number != Math.Truncate(number)) throw new ToolException("'" + Name + "' must be an integer.");
                if (number < Minimum || number > Maximum) throw new ToolException("'" + Name + "' must be from " + Minimum + " to " + Maximum + ".");
                return (int)number;
            }
            string text = value as string;
            if (text == null) throw new ToolException("'" + Name + "' must be a string.");
            if (Choices != null && !Choices.Contains(text)) throw new ToolException("'" + Name + "' must be one of: " + string.Join(", ", Choices) + ".");
            if (MaxLength > 0 && text.Length > MaxLength) throw new ToolException("'" + Name + "' must be at most " + MaxLength + " characters.");
            return text;
        }
    }

    internal sealed class McpTool
    {
        public string Name;
        public string Title;
        public string Description;
        public bool ReadOnly;
        public bool Idempotent;
        public Argument[] Arguments = new Argument[0];
        public Func<Dictionary<string, object>, object> Run;

        public Dictionary<string, object> Definition()
        {
            Dictionary<string, object> schema = new Dictionary<string, object>
            {
                { "type", "object" },
                { "properties", Arguments.ToDictionary(a => a.Name, a => (object)a.Schema()) },
                { "additionalProperties", false }
            };
            string[] required = Arguments.Where(a => a.Required).Select(a => a.Name).ToArray();
            if (required.Length > 0) schema["required"] = required;
            return new Dictionary<string, object>
            {
                { "name", Name },
                { "title", Title },
                { "description", Description },
                { "inputSchema", schema },
                { "annotations", new Dictionary<string, object> { { "title", Title }, { "readOnlyHint", ReadOnly },
                    { "destructiveHint", false }, { "idempotentHint", Idempotent }, { "openWorldHint", false } } }
            };
        }

        /// <summary>Validated arguments with defaults filled in; a null value counts as omitted.</summary>
        public Dictionary<string, object> Check(Dictionary<string, object> given)
        {
            string unknown = given.Keys.FirstOrDefault(key => Arguments.All(a => a.Name != key));
            if (unknown != null)
                throw new ToolException("Unknown argument '" + (unknown.Length > 40 ? unknown.Substring(0, 40) : unknown) + "'. "
                    + (Arguments.Length == 0 ? Name + " takes none." : "Allowed: " + string.Join(", ", Arguments.Select(a => a.Name)) + "."));

            Dictionary<string, object> values = new Dictionary<string, object>();
            foreach (Argument argument in Arguments)
            {
                object value;
                given.TryGetValue(argument.Name, out value);
                if (value != null) values[argument.Name] = argument.Check(value);
                else if (argument.Required) throw new ToolException("Missing required argument '" + argument.Name + "'.");
                else values[argument.Name] = argument.Default;
            }
            return values;
        }
    }

    internal sealed class McpTools
    {
        private static readonly string[] Kinds = { "dham", "kedar", "prayag", "temple", "peak", "lake", "village", "math", "cave", "tapasthali", "devta", "glacier", "shared" };
        private static readonly string[] Groups = { "devta", "parv", "jagar", "jeevan", "tapas", "yatra", "katha" };
        private static readonly string[] Moods = { "brahma", "dawn", "day", "dusk", "night", "diya", "walk", "mountain", "river", "silence" };

        private readonly McpTool[] _tools;

        public McpTools(AwakeHold awake, McpContent content)
        {
            Argument lang = Argument.Choice("lang", "en (English, default), hi (Hindi) or hl (Hinglish).", new[] { "en", "hi", "hl" });
            lang.Default = "en";
            Argument minutes = Argument.Whole("minutes", "How long, 1 to 1440 (default 60).", 1, 1440);
            minutes.Default = 60;
            Argument limit = Argument.Whole("limit", "Most results to return (default 10).", 1, 50);
            limit.Default = 10;
            Argument id = Argument.Text("id", "Place id, for example kedarnath (see search_places).", 64);
            id.Required = true;

            _tools = new[]
            {
                new McpTool
                {
                    Name = "keep_awake", Title = "Keep the laptop awake",
                    Description = "Stop this laptop from sleeping for a while, for example during a long task. Only the system is held: "
                        + "the screen may turn off and lock as usual. Calling again replaces the hold.",
                    Arguments = new[] { minutes, Argument.Text("reason", "A few words on why.", 200) },
                    Run = a => awake.Start((int)a["minutes"], (string)a["reason"])
                },
                new McpTool
                {
                    Name = "allow_sleep", Title = "Allow sleep again", Idempotent = true,
                    Description = "Release this server's keep_awake hold.",
                    Run = a => awake.Stop()
                },
                new McpTool
                {
                    Name = "awake_status", Title = "Keep-awake status", ReadOnly = true, Idempotent = true,
                    Description = "Whether this server is holding the laptop awake, until when, and the power source.",
                    Run = a => awake.Status()
                },
                new McpTool
                {
                    Name = "search_places", Title = "Search Himalayan places", ReadOnly = true, Idempotent = true,
                    Description = "Find places in the guide: shrines, confluences, peaks, lakes, villages and more.",
                    Arguments = new[] { Argument.Text("query", "Words to find, in English or Hindi.", 100),
                        Argument.Choice("kind", "Only this kind of place.", Kinds), limit, lang },
                    Run = a => content.SearchPlaces((string)a["query"], (string)a["kind"], (int)a["limit"], (string)a["lang"])
                },
                new McpTool
                {
                    Name = "get_place", Title = "Read one place", ReadOnly = true, Idempotent = true,
                    Description = "Everything the guide says about a place: tagged stories, practice, etiquette, season and links.",
                    Arguments = new[] { id, lang },
                    Run = a => content.Place((string)a["id"], (string)a["lang"])
                },
                new McpTool
                {
                    Name = "list_routes", Title = "Pilgrimage and walking routes", ReadOnly = true, Idempotent = true,
                    Description = "All routes in the guide with their stops in order.",
                    Arguments = new[] { lang },
                    Run = a => content.Routes((string)a["lang"])
                },
                new McpTool
                {
                    Name = "search_customs", Title = "Search hill customs", ReadOnly = true, Idempotent = true,
                    Description = "Customs, festivals and beliefs of the mountain people (at most 15 per call).",
                    Arguments = new[] { Argument.Text("query", "Words to find, in English or Hindi.", 100),
                        Argument.Whole("month", "Month 1 to 12; includes year-round customs.", 1, 12),
                        Argument.Choice("group", "Only this group.", Groups), lang },
                    Run = a => content.SearchCustoms((string)a["query"], (int?)a["month"], (string)a["group"], (string)a["lang"])
                },
                new McpTool
                {
                    Name = "get_verse", Title = "A verse for the moment", ReadOnly = true,
                    Description = "One verse with its meaning and source. Without a mood, it suits the local time of day.",
                    Arguments = new[] { Argument.Choice("mood", "What the verse is for.", Moods), lang },
                    Run = a => content.Verse((string)a["mood"], (string)a["lang"])
                }
            };
        }

        public McpTool Find(string name)
        {
            return _tools.FirstOrDefault(tool => tool.Name == name);
        }

        public object[] Definitions()
        {
            return _tools.Select(tool => (object)tool.Definition()).ToArray();
        }
    }
}
