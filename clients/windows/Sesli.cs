using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using NAudio.Wave;
using NAudio.CoreAudioApi;
[assembly: AssemblyVersion("0.2.0.0")]
[assembly: System.Runtime.Versioning.SupportedOSPlatform("windows10.0.20348")]

class Sesli : Form {
    const string Origin = "https://sesli-brkcvnt.onrender.com";
    readonly WebView2 web = new WebView2();
    WasapiRecorder capture;
    string recordingId;
    int pending;
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--version") return;
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 20348)) { MessageBox.Show("Windows 11 veya Windows build 20348 ve sonrası gerekli.", "Sesli"); return; }
        if (args.Length == 1 && args[0] == "--self-test") {
            try {
                using (var source = Task.Run(() => AudioBuilder().BuildAsync()).GetAwaiter().GetResult()) {
                    if (source.WaveFormat.Channels != 2) throw new Exception("Stereo gerekli");
                }
                Assembly.Load("Microsoft.Web.WebView2.Core");
            } catch { Environment.ExitCode = 1; }
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Sesli());
    }
    static WasapiRecorderBuilder AudioBuilder() {
        return new WasapiRecorderBuilder()
            .WithFormat(WaveFormat.CreateIeeeFloatWaveFormat(48000, 2))
            .WithProcessLoopback((uint)Environment.ProcessId, ProcessLoopbackMode.ExcludeTargetProcessTree);
    }
    Sesli() {
        Text = "Sesli"; Width = 1280; Height = 840;
        MinimumSize = new System.Drawing.Size(800, 600);
        web.Dock = DockStyle.Fill; Controls.Add(web);
        Shown += async (sender, args) => {
            try {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sesli", "Profile");
                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                await web.EnsureCoreWebView2Async(environment);
                web.CoreWebView2.NavigationStarting += (s, e) => {
                    StopAudio();
                    if (!IsTrusted(e.Uri)) e.Cancel = true;
                };
                web.CoreWebView2.NewWindowRequested += (s, e) => { e.Handled = true; };
                web.CoreWebView2.WebMessageReceived += OnMessage;
                await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.sesliDesktopAudio = true;");
                web.Source = new Uri(Origin);
            } catch (Exception error) {
                MessageBox.Show("Microsoft Edge WebView2 Runtime gerekli. " + error.Message, "Sesli");
            }
        };
        FormClosing += (s, e) => StopAudio();
    }
    static bool IsTrusted(string address) {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.GetLeftPart(UriPartial.Authority) == Origin;
    }
    void Send(object value) {
        if (!IsDisposed && web.CoreWebView2 != null && web.Source != null && IsTrusted(web.Source.ToString()))
            web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(value));
    }
    async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
        if (!IsTrusted(e.Source)) return;
        string id = null;
        try {
            var request = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(e.WebMessageAsJson);
            var type = request.ContainsKey("type") && request["type"].ValueKind == JsonValueKind.String ? request["type"].GetString() : null;
            id = request.ContainsKey("id") && request["id"].ValueKind == JsonValueKind.String ? request["id"].GetString() : null;
            if (type == "stopSystemAudio") { if (id == recordingId) StopAudio(); return; }
            if (type != "startSystemAudio" || id == null || id.Length > 64) return;
            StopAudio();
            recordingId = id;
            if (MessageBox.Show(this, "Bu bilgisayarda çalan tüm sesler yayını izleyenlere iletilecek. Sistem sesini paylaşmak istiyor musun?", "Sesli — Sistem sesi", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes || recordingId != id) {
                if (recordingId == id) recordingId = null;
                Send(new { type = "systemAudioError", id = id, message = "Sistem sesi paylaşımına izin verilmedi." });
                return;
            }
            var source = await AudioBuilder().BuildAsync();
            if (recordingId != id) { source.Dispose(); return; }
            capture = source; recordingId = id;
            source.DataAvailable += (data, flags, position, qpc) => {
                if (data.Length == 0 || capture != source || Interlocked.CompareExchange(ref pending, 1, 0) != 0) return;
                var bytes = Convert.ToBase64String(data);
                try {
                    BeginInvoke(new Action(() => {
                        try { if (capture == source) Send(new { type = "systemAudioData", id = recordingId, data = bytes }); }
                        finally { Interlocked.Exchange(ref pending, 0); }
                    }));
                } catch { Interlocked.Exchange(ref pending, 0); }
            };
            source.RecordingStopped += (s, stopped) => {
                if (capture == source && stopped.Exception != null && !IsDisposed)
                    BeginInvoke(new Action(() => {
                        if (capture != source) return;
                        Send(new { type = "systemAudioError", id = recordingId, message = stopped.Exception.Message });
                        StopAudio();
                    }));
            };
            source.StartRecording();
            Send(new { type = "systemAudioReady", id = id, sampleRate = 48000, channels = 2 });
        } catch (Exception error) {
            StopAudio();
            Send(new { type = "systemAudioError", id = id, message = "Sistem sesi açılamadı: " + error.Message });
        }
    }
    void StopAudio() {
        var source = capture;
        capture = null; recordingId = null;
        if (source != null) { source.StopRecording(); source.Dispose(); }
    }
}
