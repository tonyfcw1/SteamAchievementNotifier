using System.Runtime.InteropServices;

// Community-documented Game SDK ABI, distinct from the public device LED SDK.
// https://github.com/Legion2/open-cue-service/tree/main/src/CgSdk
sealed class GameSdk : IDisposable
{
    private const string Library = "CgSDK.x64_2015.dll";
    private bool acquired;

    [StructLayout(LayoutKind.Sequential)]
    private struct Protocol
    {
        public IntPtr Client, Server;
        public int ClientProtocol, ServerProtocol;
        public byte Incompatible;
    }

    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern Protocol CgSdkPerformProtocolHandshake();
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern int CgSdkGetLastError();
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern byte CgSdkRequestControl();
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern byte CgSdkReleaseControl();
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern byte CgSdkSetGame(string group);
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern byte CgSdkSetState(string name);
    [DllImport(Library, CallingConvention = CallingConvention.Cdecl)]
    private static extern byte CgSdkClearState(string name);

    private static void Require(byte success, string operation)
    {
        if (success == 0)
            throw new InvalidOperationException($"{operation} failed, Game SDK error {CgSdkGetLastError()}");
    }

    // Bind the trusted library once for the process. Reconnects only repeat the handshake.
    private static string? loadedPath;

    private static void Bind(string path)
    {
        if (loadedPath != null)
        {
            if (!StringComparer.OrdinalIgnoreCase.Equals(path, loadedPath))
                throw new InvalidOperationException("Restart to change the SDK path.");
            return;
        }
        if (!Path.IsPathFullyQualified(path) || !File.Exists(path) ||
            !Library.Equals(Path.GetFileName(path), StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException($"Supply an existing trusted absolute path to {Library}.");

#if SAN_ICUE
        // Hold a read lock through Load so the validated file cannot be replaced.
        using var file = File.OpenRead(path);
        if (Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(file)) !=
            "FFE5F7961EC0770D505283DE21ABAC0BC3D4B6442E6BDC7192DF710E25E6FE10")
            throw new InvalidDataException("Unsupported Game SDK. Expected CgSDK.x64_2015.dll 3.0.165.0.");
#endif
        var handle = NativeLibrary.Load(path);
        try
        {
            foreach (var symbol in new[] { nameof(CgSdkGetLastError), nameof(CgSdkPerformProtocolHandshake),
                nameof(CgSdkRequestControl), nameof(CgSdkReleaseControl), nameof(CgSdkSetGame),
                nameof(CgSdkSetState), nameof(CgSdkClearState) })
                NativeLibrary.GetExport(handle, symbol);
            NativeLibrary.SetDllImportResolver(typeof(GameSdk).Assembly,
                (name, _, _) => name == Library ? handle : IntPtr.Zero);
            loadedPath = path;
        }
        catch
        {
            NativeLibrary.Free(handle);
            throw;
        }
    }

    public void Connect(string path)
    {
        if (acquired) return;
        Bind(path);
        var protocol = CgSdkPerformProtocolHandshake();
        Console.Error.WriteLine($"SDK {Marshal.PtrToStringAnsi(protocol.Client)}, iCUE {Marshal.PtrToStringAnsi(protocol.Server)}");
        if (protocol.Incompatible != 0 || protocol.ServerProtocol == 0)
            throw new InvalidOperationException("No compatible iCUE Game SDK connection.");
        Require(CgSdkRequestControl(), "RequestControl");
        acquired = true;
        Require(CgSdkSetGame("profiles"), "SetGame");
    }

    public void Switch(string profile, bool enabled)
    {
        if (enabled) Require(CgSdkSetState(profile), "SetState");
        else Require(CgSdkClearState(profile), "ClearState");
    }

    public void ReleaseControl()
    {
        if (!acquired) return;
        Require(CgSdkReleaseControl(), "ReleaseControl");
        acquired = false;
    }

    public void Dispose() => ReleaseControl();
}
