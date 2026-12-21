using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;

Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);
var options = args.ToList();
bool simulate = options.Remove("--simulate");
bool test = options.Remove("--test");
string? Option(string key)
{
    int at = options.IndexOf(key);
    if (at < 0 || at + 1 == options.Count) return null;
    var value = options[at + 1];
    options.RemoveRange(at, 2);
    return value;
}

string? dll = Option("--dll");
var folder = Option("--profiles");
if (options.Count > 0 || (simulate && dll != null) || (dll != null && !Path.IsPathFullyQualified(dll)))
{
    Console.Error.WriteLine("SAN.iCUE [--dll <absolute path> | --simulate] [--profiles <profiles directory>] [--test]");
    return 2;
}

dll ??= Path.Combine(AppContext.BaseDirectory, "CgSDK.x64_2015.dll");
if (!simulate && folder == null)
{
    var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
    folder = new[] { "CUE5", "CUE4" }.Select(v => Path.Combine(root, "Corsair", v, "GameSdkEffects", "profiles"))
        .FirstOrDefault(dir => File.Exists(Path.Combine(dir, "priorities.cfg")));
}

using var cancel = new CancellationTokenSource();
var sdk = new GameSdk();

void Switch(string profile, bool on)
{
    // The helper stays alive between notifications. An empty Game SDK layer
    // can still mask the user's iCUE profile until control is returned.
    bool playing = false;
    try
    {
        if (simulate)
        {
            if (on) Console.Error.WriteLine("ACQUIRE");
            Console.Error.WriteLine($"{(on ? "ON" : "OFF")} {profile}");
        }
        else
        {
            if (on) sdk.Connect(dll);
            sdk.Switch(profile, on);
        }
        playing = on;
    }
    finally
    {
        if (!playing)
        {
            try
            {
                if (simulate) Console.Error.WriteLine("RELEASE");
                else sdk.ReleaseControl();
            }
            catch
            {
                // Exit on failed release so SAN can start a fresh helper next time.
                Environment.ExitCode = 1;
                cancel.Cancel();
                throw;
            }
        }
    }
}

void Send(object message) => Console.WriteLine(JsonSerializer.Serialize(message));
var player = new Player(Switch, Send, folder);
var input = new BlockingCollection<string>(64);
Console.CancelKeyPress += (_, e) => { e.Cancel = true; cancel.Cancel(); };
// Keep stdin reads off the SDK thread. No periodic polling when idle.
_ = Task.Run(() =>
{
    try
    {
        if (test)
        {
            input.Add("""{"action":"list"}""");
            int id = 0;
            foreach (var type in Player.Defaults.Keys)
            {
                input.Add(JsonSerializer.Serialize(new { action = "play", id = ++id, type, duration = 3000 }));
                if (cancel.Token.WaitHandle.WaitOne(4000)) break;
            }
        }
        else
        {
            while (Console.ReadLine() is { } line) input.Add(line, cancel.Token);
        }
    }
    catch (OperationCanceledException) { }
    catch (IOException e) { Console.Error.WriteLine(e.Message); }
    finally { input.CompleteAdding(); }
});

try
{
    Send(new { status = "ready", simulate, defaults = Player.Defaults });
    while (!input.IsCompleted)
    {
        long? id = null;
        try
        {
            if (player.Remaining == 0) player.Stop("timeout");
            if (!input.TryTake(out var line, player.Remaining, cancel.Token)) continue;
            var command = JsonSerializer.Deserialize<Command>(line, JsonSerializerOptions.Web)
                ?? throw new ArgumentException("Expected a JSON object.");
            id = command.Id;
            if (command.Action == "quit") break;
            player.Handle(command);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            Send(new { status = "error", id, message = e.Message });
        }
    }
}
catch (OperationCanceledException) { }
finally
{
    try { player.Stop("exit"); }
    catch (Exception e) { Console.Error.WriteLine(e.Message); Environment.ExitCode = 1; }
    try { sdk.Dispose(); }
    catch (Exception e) { Console.Error.WriteLine(e.Message); Environment.ExitCode = 1; }
}
return Environment.ExitCode;

record Command(string Action, long? Id, string? Type, int? Duration, Dictionary<string,string?>? Profiles);
