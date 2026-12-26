using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Text.Json;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using NAudio.Wave;
using NAudio.CoreAudioApi;
[assembly: AssemblyVersion("0.5.5.0")]
[assembly: System.Runtime.Versioning.SupportedOSPlatform("windows10.0.20348")]

class Sesli : Form {
    [DllImport("kernel32.dll")] static extern bool AttachConsole(uint processId);
    const string Origin = "https://sesli-brkcvnt.onrender.com";
    readonly WebView2 web = new WebView2();
    WasapiRecorder capture;
    string recordingId;
    int pending;
    readonly ConcurrentQueue<byte[]> audioQueue = new ConcurrentQueue<byte[]>();
    int queuedBytes;
    CoreWebView2SharedBuffer sharedAudio;
    bool sharedAudioBusy;
    long audioSequence;
    bool updating;
    readonly System.Windows.Forms.Timer audioPump = new System.Windows.Forms.Timer { Interval = 20 };
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--version") { AttachConsole(unchecked((uint)-1)); Console.WriteLine(Assembly.GetExecutingAssembly().GetName().Version); return; }
        if (args.Length == 1 && args[0] == "--updater-self-test") {
            AttachConsole(unchecked((uint)-1));
            try { Updates.SelfTest(); Console.WriteLine("Güncelleme doğrulaması geçti."); }
            catch (Exception error) { Console.WriteLine(error.Message); Environment.ExitCode = 1; }
            return;
        }
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 20348)) { MessageBox.Show("Windows 11 veya Windows build 20348 ve sonrası gerekli.", "Sesli"); return; }
        if (args.Length == 1 && args[0] == "--media-self-test") {
            AttachConsole(unchecked((uint)-1));
            try {
                int inputBytes = 0, systemBytes = 0;
                float systemPeak = 0;
                using (var microphone = Task.Run(() => new WasapiRecorderBuilder().WithDefaultDeviceStreamRouting().BuildAsync()).GetAwaiter().GetResult()) {
                    using (var stopped = new ManualResetEventSlim()) {
                        microphone.DataAvailable += (data, flags, position, qpc) => Interlocked.Add(ref inputBytes, data.Length);
                        microphone.RecordingStopped += (s, e) => stopped.Set();
                        microphone.StartRecording(); Thread.Sleep(1000); microphone.StopRecording();
                        if (!stopped.Wait(3000) || inputBytes == 0) throw new Exception("Mikrofon verisi alınamadı.");
                    }
                }
                using (var source = Task.Run(() => AudioBuilder().BuildAsync()).GetAwaiter().GetResult()) {
                    using (var stopped = new ManualResetEventSlim()) {
                        source.DataAvailable += (data, flags, position, qpc) => {
                            Interlocked.Add(ref systemBytes, data.Length);
                            foreach (float sample in MemoryMarshal.Cast<byte, float>(data)) systemPeak = Math.Max(systemPeak, Math.Abs(sample));
                        };
                        source.RecordingStopped += (s, e) => stopped.Set();
                        source.StartRecording(); Thread.Sleep(3000); source.StopRecording();
                        if (!stopped.Wait(3000) || systemBytes == 0 || systemPeak < 0.000001f)
                            throw new Exception("Sistem sesi sinyali alınamadı; kontrol sırasında başka uygulamada ses çalmalı.");
                    }
                }
                Console.WriteLine("Mikrofon ve sistem sesi yakalandı: " + inputBytes + ", " + systemBytes + " bayt. Sistem sesi tepe değeri: " + systemPeak + ". Ses saklanmadı.");
            } catch (Exception error) { Console.WriteLine(error.Message); Environment.ExitCode = 1; }
            return;
        }
        if (args.Length == 1 && args[0] == "--self-test") {
            try {
                using (var source = Task.Run(() => AudioBuilder().BuildAsync()).GetAwaiter().GetResult()) {
                    if (source.WaveFormat.Channels != 2) throw new Exception("Stereo gerekli");
                }
                Assembly.Load("Microsoft.Web.WebView2.Core");
            } catch { Environment.ExitCode = 1; }
            return;
        }
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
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
        audioPump.Tick += (s, e) => DrainAudio();
        audioPump.Start();
        Text = "Sesli"; Width = 1280; Height = 840;
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        MinimumSize = new System.Drawing.Size(800, 600);
        web.Dock = DockStyle.Fill; Controls.Add(web);
        Shown += async (sender, args) => {
            try {
                var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sesli", "Profile");
                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                await web.EnsureCoreWebView2Async(environment);
                web.CoreWebView2.NavigationStarting += (s, e) => {
                    if (IsTrusted(e.Uri)) StopAudio();
                    else { e.Cancel = true; if (e.IsUserInitiated) OpenExternal(e.Uri); }
                };
                web.CoreWebView2.NewWindowRequested += (s, e) => { e.Handled = true; if (e.IsUserInitiated) OpenExternal(e.Uri); };
                web.CoreWebView2.WebMessageReceived += OnMessage;
                await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.sesliDesktopAudio = true;");
                await web.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.sesliClient = " + JsonSerializer.Serialize(new { platform = RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "windows-arm64" : "windows-x64", version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3) }) + ";");
                web.Source = new Uri(Origin);
            } catch (Exception error) {
                MessageBox.Show("Microsoft Edge WebView2 Runtime gerekli. " + error.Message, "Sesli");
            }
        };
        FormClosing += (s, e) => { audioPump.Stop(); audioPump.Dispose(); StopAudio(); };
    }
    static bool IsTrusted(string address) {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.GetLeftPart(UriPartial.Authority) == Origin;
    }
    static void OpenExternal(string address) {
        if (Uri.TryCreate(address, UriKind.Absolute, out var uri) && (uri.Scheme == "https" || uri.Scheme == "http")) {
            try { Process.Start(new ProcessStartInfo(uri.ToString()) { UseShellExecute = true }); }
            catch (Exception) { MessageBox.Show("Bağlantı tarayıcıda açılamadı.", "Sesli"); }
        }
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
            if (request == null) return;
            var type = request.ContainsKey("type") && request["type"].ValueKind == JsonValueKind.String ? request["type"].GetString() : null;
            if (type == "installUpdate") { await InstallUpdate(); return; }
            id = request.ContainsKey("id") && request["id"].ValueKind == JsonValueKind.String ? request["id"].GetString() : null;
            if (type == "stopSystemAudio") { if (id == recordingId) StopAudio(); return; }
            if (type == "systemAudioConsumed") {
                if (id == recordingId && request.TryGetValue("sequence", out var sequence) && sequence.ValueKind == JsonValueKind.Number && sequence.TryGetInt64(out var number) && number == audioSequence) sharedAudioBusy = false;
                return;
            }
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
            if (request.TryGetValue("sharedBuffer", out var shared) && shared.ValueKind == JsonValueKind.True) {
                if (web.Source == null || !IsTrusted(web.Source.ToString())) { StopAudio(); return; }
                sharedAudio = web.CoreWebView2.Environment.CreateSharedBuffer(768000);
                web.CoreWebView2.PostSharedBufferToScript(sharedAudio, CoreWebView2SharedBufferAccess.ReadOnly, JsonSerializer.Serialize(new { type = "systemAudioBuffer", id = id }));
            }
            source.DataAvailable += (data, flags, position, qpc) => {
                lock (audioQueue) {
                    if (data.Length == 0 || capture != source) return;
                    if (queuedBytes + data.Length > 768000) { Interlocked.Exchange(ref pending, 1); return; }
                    var packet = data.ToArray();
                    audioQueue.Enqueue(packet);
                    Interlocked.Add(ref queuedBytes, packet.Length);
                }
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
            if (id == recordingId) StopAudio();
            Send(new { type = "systemAudioError", id = id, message = "Sistem sesi açılamadı: " + error.Message });
        }
    }
    async Task InstallUpdate() {
        if (updating) return;
        updating = true;
        try {
            string platform = RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "windows-arm64" : "windows-x64";
            var package = await Updates.Latest(Origin, platform);
            if (package.Version <= Version.Parse(Assembly.GetExecutingAssembly().GetName().Version.ToString(3))) {
                Send(new { type = "update-status", message = "Uygulaman güncel.", done = true }); return;
            }
            if (MessageBox.Show(this, "Sesli " + package.Version + " indirilsin ve kurulsun mu? Uygulama yeniden başlayacak.", "Sesli güncellemesi", MessageBoxButtons.YesNo) != DialogResult.Yes) {
                Send(new { type = "update-status", message = "Güncelleme ertelendi.", done = true }); return;
            }
            string file = await Updates.Download(package, percent => Send(new { type = "update-status", message = "Güncelleme indiriliyor · %" + percent }));
            Process.Start(new ProcessStartInfo(file, "--wait-for " + Environment.ProcessId) { UseShellExecute = true });
            Close();
        } catch (Exception error) { Send(new { type = "update-status", message = "Güncelleme kurulamadı: " + error.Message, error = true }); }
        finally { updating = false; }
    }
    void StopAudio() {
        var source = capture;
        capture = null; recordingId = null;
        if (source != null) { source.StopRecording(); source.Dispose(); }
        lock (audioQueue) {
            while (audioQueue.TryDequeue(out var packet)) Interlocked.Add(ref queuedBytes, -packet.Length);
        }
        Interlocked.Exchange(ref pending, 0);
        sharedAudio?.Dispose(); sharedAudio = null; sharedAudioBusy = false; audioSequence = 0;
    }
    void DrainAudio() {
        if (capture == null) return;
        if (Interlocked.Exchange(ref pending, 0) != 0) {
            Send(new { type = "systemAudioError", id = recordingId, message = "Sistem sesi işlenemedi: uygulama iki saniyeden uzun süre meşgul kaldı. Yayını yeniden başlat." });
            StopAudio();
            return;
        }
        if (sharedAudioBusy) return;
        using (var buffer = new MemoryStream()) {
            while (buffer.Length < 76800 && audioQueue.TryDequeue(out var packet)) {
                Interlocked.Add(ref queuedBytes, -packet.Length);
                buffer.Write(packet, 0, packet.Length);
            }
            if (buffer.Length == 0) return;
            if (sharedAudio == null) Send(new { type = "systemAudioData", id = recordingId, data = Convert.ToBase64String(buffer.ToArray()) });
            else {
                if (buffer.Length > 768000) {
                    Send(new { type = "systemAudioError", id = recordingId, message = "Sistem sesi paketi işlenemedi. Yayını yeniden başlat." });
                    StopAudio(); return;
                }
                using (var target = sharedAudio.OpenStream()) buffer.WriteTo(target);
                sharedAudioBusy = true;
                Send(new { type = "systemAudioData", id = recordingId, byteLength = buffer.Length, sequence = ++audioSequence });
            }
        }
    }
}
