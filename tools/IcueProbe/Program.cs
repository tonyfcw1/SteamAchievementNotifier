using System.Diagnostics;
using System.Net.Http.Json;

const string profile = "SAN_Rare";
using var cancel = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) => { e.Cancel = true; cancel.Cancel(); };
try
{
    if (args is [] or ["check"])
    {
        var processes = Process.GetProcessesByName("iCUE");
        Console.WriteLine($"iCUE processes: {processes.Length}");
        foreach (var p in processes) Console.WriteLine(p.MainModule?.FileVersionInfo.ProductVersion);
        foreach (var version in new[] { "CUE5", "CUE4" })
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "Corsair", version, "GameSdkEffects", "profiles");
            foreach (var file in new[] { "priorities.cfg", profile + ".cueprofile" })
                Console.WriteLine($"{Path.Combine(dir,file)}: {File.Exists(Path.Combine(dir,file))}");
        }
        Console.WriteLine("Usage: IcueProbe check | simulate | direct <absolute DLL path> | service");
        return 0;
    }

    using var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
    {
        BaseAddress = new Uri("http://127.0.0.1:25555/api/"), Timeout = TimeSpan.FromSeconds(3)
    };
    Action<bool> set;
    using var sdk = new GameSdk();
    switch (args)
    {
        case ["simulate"]:
            Console.WriteLine("SIMULATION ONLY - no device access");
            set = _ => { };
            break;
        case ["direct", var dll]:
            sdk.Connect(dll);
            set = on => sdk.Switch(profile, on);
            break;
        case ["service"]:
            var state = $"profiles/{profile}/state";
            // The service's connection flag can stay false when AutoSync is disabled.
            if (!await http.GetFromJsonAsync<bool>("sdk/control"))
                throw new InvalidOperationException("Service disconnected or missing SDK control.");
            if (await http.GetFromJsonAsync<bool>(state))
                throw new InvalidOperationException("SAN_Rare already active. Leaving it untouched.");
            set = on =>
            {
                using var response = http.PutAsync($"{state}/{(on ? "true" : "false")}", null)
                    .GetAwaiter().GetResult();
                response.EnsureSuccessStatusCode();
                if (http.GetFromJsonAsync<bool>(state).GetAwaiter().GetResult() != on)
                    throw new InvalidOperationException("Service state mismatch.");
            };
            break;
        default:
            throw new ArgumentException("Run IcueProbe check for usage.");
    }

    foreach (var (label, ms, gap) in new[] {
        ("3s", 3000, 2000), ("8s", 8000, 2000), ("early stop 1s", 1000, 2000),
        ("repeat A", 1500, 100), ("repeat B", 1500, 0) })
    {
        cancel.Token.ThrowIfCancellationRequested();
        var timer = new Stopwatch();
        try
        {
            set(true);
            timer.Start();
            Console.WriteLine($"{DateTime.Now:HH:mm:ss.fff} ON  {label}");
            cancel.Token.WaitHandle.WaitOne(ms);
        }
        catch (Exception startError)
        {
            Console.Error.WriteLine(startError.Message);
            throw;
        }
        finally
        {
            set(false);
            Console.WriteLine($"{DateTime.Now:HH:mm:ss.fff} OFF after {timer.ElapsedMilliseconds} ms");
        }
        cancel.Token.WaitHandle.WaitOne(gap);
        cancel.Token.ThrowIfCancellationRequested();
    }
    Console.WriteLine("Sequence completed. Physical lighting and restoration require visual confirmation.");
    return 0;
}
catch (OperationCanceledException) when (cancel.IsCancellationRequested)
{
    Console.Error.WriteLine("Cancelled.");
    return 130;
}
catch (Exception ex)
{
    Console.Error.WriteLine(ex.GetBaseException().Message);
    return 1;
}
