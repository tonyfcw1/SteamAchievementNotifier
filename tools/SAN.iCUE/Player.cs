using System.Text.RegularExpressions;

sealed class Player(Action<string,bool> toggle, Action<object> send, string? folder)
{
    public static readonly Dictionary<string,string> Defaults = new()
    {
        ["main"] = "SAN_Normal", ["rare"] = "SAN_Rare", ["plat"] = "SAN_100"
    };
    private readonly Dictionary<string,string> profiles = new(Defaults);
    private static readonly Regex Name = new(@"\A[A-Za-z0-9_]+\z");
    private record Playback(long Id, string Profile, long Deadline);
    private Playback? active;

    public int Remaining => active == null ? Timeout.Infinite :
        (int)Math.Max(0, active.Deadline - Environment.TickCount64);

    // priorities.cfg declares SDK state names, which may differ from exported filenames.
    private string[] Available()
    {
        if (folder == null) return [];
        return File.ReadLines(Path.Combine(folder, "priorities.cfg"))
            .Select(line => line.Split('=', 2, StringSplitOptions.TrimEntries))
            .Where(parts => parts.Length == 2 && Name.IsMatch(parts[0]) && int.TryParse(parts[1], out _))
            .Select(parts => parts[0]).Distinct().ToArray();
    }

    public void Stop(string reason)
    {
        if (active is not { } previous) return;
        active = null;
        toggle(previous.Profile, false);
        send(new { status = "stopped", id = previous.Id, reason });
    }

    public void Handle(Command cmd)
    {
        switch (cmd.Action)
        {
            case "list":
                send(new { status = "profiles", available = folder == null ? null : Available(), profiles });
                return;
            case "configure":
                if (cmd.Profiles == null || cmd.Profiles.Any(pair => !Defaults.ContainsKey(pair.Key) ||
                    (!string.IsNullOrEmpty(pair.Value) && !Name.IsMatch(pair.Value))))
                    throw new ArgumentException("Use main, rare, plat with a profile name or null.");
                foreach (var (key, value) in cmd.Profiles) profiles[key] = value ?? "";
                send(new { status = "configured", profiles });
                return;
            case "stop":
                if (cmd.Id == null) throw new ArgumentException("Missing playback id.");
                if (cmd.Id == active?.Id) Stop("requested");
                else send(new { status = "ignored", id = cmd.Id });
                return;
            case "play":
                Play(cmd);
                return;
            default:
                throw new ArgumentException("Unknown action.");
        }
    }

    private void Play(Command cmd)
    {
        var tier = cmd.Type switch
        {
            "main" or "semi" => "main",
            "rare" => "rare",
            "set" or "plat" => "plat",
            _ => throw new ArgumentException("Unknown SAN type.")
        };
        if (cmd.Id is not long id || id < 0 || cmd.Duration is not int duration || duration <= 0)
            throw new ArgumentException("Expected a nonnegative id and positive duration in ms.");
        var profile = profiles[tier];
        Stop("replaced");
        if (profile == "" || (folder != null && !Available().Contains(profile)))
        {
            send(new { status = "skipped", id, tier, reason = profile == "" ? "disabled" : "missing", profile });
            return;
        }
        var deadline = Environment.TickCount64 + duration;
        toggle(profile, true);
        active = new Playback(id, profile, deadline);
        send(new { status = "playing", id, tier, profile, duration });
    }
}
