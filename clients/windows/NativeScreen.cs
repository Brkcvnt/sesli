using System;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using Windows.Graphics.Imaging;
using WinRT;

// WGC retains the Windows capture border; no browser screen-capture session is opened.
sealed class NativeScreen : IDisposable {
    readonly Form owner;
    readonly WebView2 web;
    readonly Action<object> send;
    readonly Action ended;
    readonly object gate = new object();
    readonly int height, fps;
    IDirect3DDevice device;
    Direct3D11CaptureFramePool pool;
    GraphicsCaptureSession session;
    GraphicsCaptureItem item;
    CoreWebView2SharedBuffer buffer;
    IntPtr pixels;
    ulong pixelCapacity;
    Form picker;
    SizeInt32 poolSize;
    long sequence, waiting, nextFrame, lastSent;
    int busy, disposed;
    Source source;
    public string Id { get; }
    public bool AudioAllowed { get; }
    public uint? AudioProcess {
        get {
            if (source == null || Volatile.Read(ref disposed) != 0 || !source.Valid()) throw new InvalidOperationException("Paylaşılan kaynak kapandı.");
            return source.Monitor ? null : source.ProcessId;
        }
    }
    public NativeScreen(Form owner, WebView2 web, Action<object> send, Action ended, string id, int height, int fps, bool audio) {
        if (!Guid.TryParse(id, out _) || (height != 720 && height != 1080) || (fps != 30 && fps != 60)) throw new ArgumentException("Geçersiz yayın ayarı.");
        this.owner = owner; this.web = web; this.send = send; this.ended = ended;
        Id = id; this.height = height; this.fps = fps; AudioAllowed = audio;
    }
    public void Start() {
        if (!GraphicsCaptureSession.IsSupported()) throw new NotSupportedException("Bu Windows cihazında yerel ekran yakalama desteklenmiyor.");
        using (picker = new Form { Text = "Sesli — Paylaşılacak ekran veya pencere", Size = new Size(640, 480), StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false }) {
            var description = new Label { Dock = DockStyle.Top, Height = 62, Padding = new Padding(12), Text = AudioAllowed ? "Bir kaynak seç. Pencerede yalnızca seçilen uygulamanın sesi; tüm ekranda Sesli dışındaki sistem sesleri paylaşılır." : "Bir ekran veya pencere seç. Bu yayın sessiz paylaşılacak." };
            var list = new ListBox { Dock = DockStyle.Fill, IntegralHeight = false, Font = new Font("Segoe UI", 11), AccessibleName = "Paylaşılacak kaynak" };
            foreach (var screen in Screen.AllScreens) {
                var point = new Point(screen.Bounds.Left + screen.Bounds.Width / 2, screen.Bounds.Top + screen.Bounds.Height / 2);
                list.Items.Add(new Source { Handle = MonitorFromPoint(point, 2), Monitor = true, Title = "Ekran · " + screen.DeviceName + (screen.Primary ? " (Ana ekran)" : "") });
            }
            EnumWindows((handle, _) => {
                GetWindowThreadProcessId(handle, out uint pid);
                if (!IsWindowVisible(handle) || pid == Environment.ProcessId || GetWindow(handle, 4) != IntPtr.Zero) return true;
                var title = new StringBuilder(512); GetWindowText(handle, title, title.Capacity);
                if (title.Length > 0 && (DwmGetWindowAttribute(handle, 14, out int cloaked, sizeof(int)) != 0 || cloaked == 0))
                    list.Items.Add(new Source { Handle = handle, ProcessId = pid, Title = "Pencere · " + title });
                return true;
            }, IntPtr.Zero);
            var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 54, FlowDirection = FlowDirection.RightToLeft, Padding = new Padding(8) };
            var share = new Button { Text = "Paylaş", DialogResult = DialogResult.OK, AutoSize = true, Enabled = false };
            var cancel = new Button { Text = "Vazgeç", DialogResult = DialogResult.Cancel, AutoSize = true };
            list.SelectedIndexChanged += (_, __) => share.Enabled = list.SelectedItem != null;
            buttons.Controls.Add(share); buttons.Controls.Add(cancel);
            picker.Controls.Add(list); picker.Controls.Add(description); picker.Controls.Add(buttons);
            picker.AcceptButton = share; picker.CancelButton = cancel;
            if (picker.ShowDialog(owner) != DialogResult.OK || list.SelectedItem is not Source selected) throw new OperationCanceledException("Paylaşım iptal edildi.");
            source = selected;
        }
        picker = null;
        StartCapture();
    }
    void StartCapture() {
        if (Volatile.Read(ref disposed) != 0) throw new OperationCanceledException();
        if (!source.Valid()) throw new InvalidOperationException("Seçilen pencere kapandı.");
        item = CaptureItem(source.Handle, source.Monitor);
        poolSize = item.Size;
        if (poolSize.Width < 1 || poolSize.Height < 1 || poolSize.Width > 16384 || poolSize.Height > 16384) throw new InvalidOperationException("Ekran boyutu desteklenmiyor.");
        device = CreateDevice();
        buffer = web.CoreWebView2.Environment.CreateSharedBuffer((ulong)(height * height * 16 / 9 * 4));
        // WebView2 COM properties belong to the UI thread; the worker only uses mapped memory.
        pixels = buffer.Buffer;
        pixelCapacity = buffer.Size;
        web.CoreWebView2.PostSharedBufferToScript(buffer, CoreWebView2SharedBufferAccess.ReadOnly, JsonSerializer.Serialize(new { type = "nativeScreenBuffer", id = Id }));
        pool = Direct3D11CaptureFramePool.CreateFreeThreaded(device, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, poolSize);
        pool.FrameArrived += FrameArrived;
        item.Closed += ItemClosed;
        session = pool.CreateCaptureSession(item);
        session.IsCursorCaptureEnabled = true;
        send(new { type = "nativeScreenReady", id = Id, fps, surface = source.Monitor ? "monitor" : "window", name = item.DisplayName });
        nextFrame = Stopwatch.GetTimestamp();
        session.StartCapture();
    }
    public void Acknowledge(long value) { if (value > 0) Interlocked.CompareExchange(ref waiting, 0, value); }
    void ItemClosed(GraphicsCaptureItem sender, object args) { Fail("Paylaşılan pencere veya ekran kapandı.", true); }
    async void FrameArrived(Direct3D11CaptureFramePool sender, object args) {
        if (Interlocked.CompareExchange(ref busy, 1, 0) != 0) {
            try { using (var skipped = sender.TryGetNextFrame()) { } } catch (Exception) { if (Volatile.Read(ref disposed) == 0) Fail("Windows ekran yakalaması kesildi."); }
            return;
        }
        SizeInt32 resized = default;
        try {
            using (var frame = sender.TryGetNextFrame()) {
                if (frame == null || Volatile.Read(ref disposed) != 0) return;
                long now = Stopwatch.GetTimestamp();
                if (Interlocked.Read(ref waiting) != 0) {
                    if (now - Interlocked.Read(ref lastSent) > Stopwatch.Frequency * 5) Fail("Ekran aktarımı yanıt vermedi. Yayını yeniden başlat.");
                    return;
                }
                if (!Due(ref nextFrame, now, fps)) return;
                if (!source.Valid()) { Fail("Paylaşılan kaynak kapandı.", true); return; }
                resized = frame.ContentSize;
                if (resized.Width < 1 || resized.Height < 1) return;
                using (var bitmap = await SoftwareBitmap.CreateCopyFromSurfaceAsync(frame.Surface, BitmapAlphaMode.Ignore)) {
                    int sourceWidth = Math.Min(resized.Width, bitmap.PixelWidth), sourceHeight = Math.Min(resized.Height, bitmap.PixelHeight);
                    var size = Fit(sourceWidth, sourceHeight, height);
                    long current;
                    lock (gate) {
                        if (disposed != 0) return;
                        CopyPixels(bitmap, sourceWidth, sourceHeight, size.Width, size.Height, pixels, pixelCapacity);
                        current = ++sequence; Interlocked.Exchange(ref waiting, current); Interlocked.Exchange(ref lastSent, now);
                    }
                    Post(() => send(new { type = "nativeScreenFrame", id = Id, sequence = current, width = size.Width, height = size.Height, byteLength = size.Width * size.Height * 4 }));
                }
            }
            lock (gate) {
                if (disposed == 0 && resized.Width > 0 && resized.Height > 0 && (resized.Width != poolSize.Width || resized.Height != poolSize.Height)) {
                    if (resized.Width > 16384 || resized.Height > 16384) throw new InvalidOperationException("Ekran boyutu desteklenmiyor.");
                    poolSize = resized; pool.Recreate(device, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, poolSize);
                }
            }
        } catch (Exception error) { if (Volatile.Read(ref disposed) == 0) Fail("Windows ekran karesi alınamadı (" + error.HResult.ToString("X8") + "). Kaynağı yeniden seç."); }
        finally { Interlocked.Exchange(ref busy, 0); }
    }
    void Post(Action action) {
        if (owner.IsDisposed || !owner.IsHandleCreated || Volatile.Read(ref disposed) != 0) return;
        try { owner.BeginInvoke(new Action(() => { if (Volatile.Read(ref disposed) == 0) action(); })); }
        catch (InvalidOperationException) { }
    }
    void Fail(string message, bool normal = false) { Post(() => { send(new { type = normal ? "nativeScreenEnded" : "nativeScreenError", id = Id, message }); ended(); }); }
    public void Dispose() {
        lock (gate) {
            if (Interlocked.Exchange(ref disposed, 1) != 0) return;
            if (picker != null && !picker.IsDisposed) picker.Close();
            if (item != null) item.Closed -= ItemClosed;
            if (pool != null) pool.FrameArrived -= FrameArrived;
            session?.Dispose(); pool?.Dispose(); device?.Dispose(); buffer?.Dispose();
            session = null; pool = null; device = null; buffer = null;
            pixels = IntPtr.Zero; pixelCapacity = 0;
        }
    }
    internal static Size Fit(int width, int height, int maximum) {
        if (width < 1 || height < 1 || width > 16384 || height > 16384 || (maximum != 720 && maximum != 1080)) throw new ArgumentOutOfRangeException();
        double scale = Math.Min(1, Math.Min((double)maximum / height, (maximum * 16.0 / 9) / width));
        return new Size(Math.Max(2, (int)(width * scale) / 2 * 2), Math.Max(2, (int)(height * scale) / 2 * 2));
    }
    internal static bool Due(ref long next, long now, int fps) {
        if (fps != 30 && fps != 60) throw new ArgumentOutOfRangeException(nameof(fps));
        if (now < next) return false;
        long interval = Stopwatch.Frequency / fps;
        next += ((now - next) / interval + 1) * interval;
        return true;
    }
    internal static void SettingsSelfTest() {
        if (Fit(3840, 2160, 720) != new Size(1280, 720) || Fit(1920, 1080, 1080) != new Size(1920, 1080)) throw new Exception("Yayın boyutu hatalı.");
        foreach (int rate in new[] { 30, 60 }) {
            long next = 0; int count = 0;
            for (long tick = 0; tick < Stopwatch.Frequency; tick += Stopwatch.Frequency / 600) if (Due(ref next, tick, rate)) count++;
            if (Math.Abs(count - rate) > 1) throw new Exception("Kare hızı sınırı hatalı.");
        }
        try { long next = 0; Due(ref next, 1, 15); throw new Exception("15 FPS kabul edildi."); } catch (ArgumentOutOfRangeException) { }
        try { Fit(0, 100, 720); throw new Exception("Geçersiz boyut kabul edildi."); } catch (ArgumentOutOfRangeException) { }
    }
    internal static void SelfTest() {
        SettingsSelfTest();
        using (var testWindow = new Form { Text = "Sesli — Yerel yakalama testi", Size = new Size(640, 400), BackColor = Color.Red, StartPosition = FormStartPosition.CenterScreen }) {
            Exception failure = null;
            testWindow.Shown += async (_, __) => {
                try {
                    ShowWindow(testWindow.Handle, 4);
                    await Task.Delay(150);
                    Console.WriteLine("WGC: Direct3D aygıtı oluşturuluyor.");
                    using (var testDevice = CreateDevice()) {
                        Console.WriteLine("WGC: yalnızca test penceresi seçiliyor.");
                        var target = CaptureItem(testWindow.Handle, false);
                        foreach (int rate in new[] { 30, 60 }) {
                            Console.WriteLine("WGC: " + rate + " FPS kare havuzu başlatılıyor.");
                            using (var frames = Direct3D11CaptureFramePool.CreateFreeThreaded(testDevice, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, target.Size))
                            using (var testSession = frames.CreateCaptureSession(target))
                            using (var paint = new System.Windows.Forms.Timer { Interval = 8 }) {
                                int count = 0, processing = 0; long next = Stopwatch.GetTimestamp();
                                Exception frameError = null;
                                frames.FrameArrived += async (sender, args) => {
                                    try {
                                        using (var frame = sender.TryGetNextFrame()) {
                                            if (frame == null || !Due(ref next, Stopwatch.GetTimestamp(), rate) || Interlocked.CompareExchange(ref processing, 1, 0) != 0) return;
                                            try {
                                                using (var bitmap = await SoftwareBitmap.CreateCopyFromSurfaceAsync(frame.Surface, BitmapAlphaMode.Ignore)) {
                                                    var memory = Marshal.AllocHGlobal(64);
                                                    try {
                                                        CopyPixels(bitmap, bitmap.PixelWidth, bitmap.PixelHeight, 4, 4, memory, 64);
                                                        if (Marshal.ReadByte(memory, 40) < 200 || Marshal.ReadByte(memory, 43) != 255) throw new Exception("Yakalanan renk veya alfa hatalı.");
                                                        Interlocked.Increment(ref count);
                                                    } finally { Marshal.FreeHGlobal(memory); }
                                                }
                                            } finally { Interlocked.Exchange(ref processing, 0); }
                                        }
                                    } catch (Exception error) { frameError = error; }
                                };
                                int position = 0;
                                paint.Tick += (s, e) => { using (var graphics = testWindow.CreateGraphics()) { graphics.FillRectangle(Brushes.Red, 0, 0, 640, 400); graphics.FillRectangle(Brushes.Blue, (position++ * 7) % 200, 0, 20, 20); } };
                                testSession.StartCapture(); paint.Start();
                                await Task.Delay(2000); paint.Stop(); testSession.Dispose();
                                for (int i = 0; i < 100 && Volatile.Read(ref processing) != 0; i++) await Task.Delay(10);
                                if (frameError != null) throw frameError;
                                if (count < 2) throw new Exception("Yerel ekran karesi alınamadı.");
                                Console.WriteLine("Yerel pencere yakalama " + rate + " FPS hedefinde: " + count + " kare / 2 saniye; RGBA doğrulandı.");
                            }
                        }
                    }
                    await BridgeSelfTest(testWindow);
                } catch (Exception error) { failure = error; }
                finally { testWindow.Close(); }
            };
            Application.Run(testWindow);
            if (failure != null) throw failure;
        }
    }
    static async Task BridgeSelfTest(Form testWindow) {
        using (var web = new WebView2 { Dock = DockStyle.Fill }) {
            testWindow.Controls.Add(web);
            var completed = new TaskCompletionSource<bool>();
            string testProfile = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "Sesli-Screen-Bridge-Test");
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, testProfile));
            NativeScreen capture = null;
            web.CoreWebView2.WebMessageReceived += (sender, args) => {
                try {
                    using (var json = JsonDocument.Parse(args.WebMessageAsJson)) {
                        var message = json.RootElement;
                        if (message.GetProperty("type").GetString() == "frame") {
                            capture.Acknowledge(message.GetProperty("sequence").GetInt64());
                            if (message.GetProperty("red").GetInt32() < 200 || message.GetProperty("alpha").GetInt32() != 255) throw new Exception("WebView görüntü tamponu hatalı.");
                            completed.TrySetResult(true);
                        } else if (message.GetProperty("type").GetString() == "ready") {
                            capture = new NativeScreen(testWindow, web, value => web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(value)),
                                () => completed.TrySetException(new Exception("Gerçek WebView görüntü aktarımı başarısız.")), Guid.NewGuid().ToString(), 720, 30, false);
                            capture.source = new Source { Handle = testWindow.Handle, ProcessId = (uint)Environment.ProcessId };
                            capture.StartCapture();
                        } else completed.TrySetException(new Exception("WebView tamponu okunamadı."));
                    }
                } catch (Exception error) { completed.TrySetException(error); }
            };
            web.CoreWebView2.ProcessFailed += (s, e) => completed.TrySetException(new Exception("WebView görüntü işlemi kapandı."));
            web.NavigateToString(@"<!doctype html><body style='margin:0;background:red'><script>
let pixels;
chrome.webview.addEventListener('sharedbufferreceived', event => { pixels = event.getBuffer(); });
chrome.webview.addEventListener('message', ({data}) => {
  if(data.type !== 'nativeScreenFrame') return;
  try {
    const image = new ImageData(new Uint8ClampedArray(pixels,0,data.byteLength),data.width,data.height);
    const at = (Math.floor(data.height/2)*data.width+Math.floor(data.width/2))*4;
    chrome.webview.postMessage({type:'frame',sequence:data.sequence,red:image.data[at],alpha:image.data[at+3]});
  } catch { chrome.webview.postMessage({type:'error'}); }
});
addEventListener('load',()=>setTimeout(()=>chrome.webview.postMessage({type:'ready'}),200));
</script>");
            try { await completed.Task.WaitAsync(TimeSpan.FromSeconds(10)); Console.WriteLine("Gerçek WebView paylaşımlı bellek aktarımı doğrulandı."); }
            finally { capture?.Dispose(); testWindow.Controls.Remove(web); }
        }
    }
    static unsafe void CopyPixels(SoftwareBitmap bitmap, int width, int height, int outputWidth, int outputHeight, IntPtr target, ulong targetLength) {
        using (var locked = bitmap.LockBuffer(BitmapBufferAccessMode.Read))
        using (var reference = locked.CreateReference()) {
            reference.As<IMemoryBufferByteAccess>().GetBuffer(out IntPtr data, out uint capacity);
            var plane = locked.GetPlaneDescription(0);
            if (plane.Stride < width * 4 || plane.StartIndex < 0 || (long)plane.StartIndex + (long)(height - 1) * plane.Stride + width * 4 > capacity || (ulong)(outputWidth * outputHeight * 4) > targetLength) throw new InvalidOperationException("Geçersiz görüntü tamponu.");
            var input = (byte*)data + plane.StartIndex; var output = (uint*)target;
            for (int y = 0; y < outputHeight; y++) {
                var row = (uint*)(input + (long)(y * (long)height / outputHeight) * plane.Stride);
                for (int x = 0; x < outputWidth; x++) {
                    uint pixel = row[(int)(x * (long)width / outputWidth)];
                    output[y * outputWidth + x] = (pixel & 0x0000ff00) | ((pixel & 0x00ff0000) >> 16) | ((pixel & 0x000000ff) << 16) | 0xff000000;
                }
            }
        }
    }
    sealed class Source {
        public IntPtr Handle; public bool Monitor; public uint ProcessId; public string Title;
        public bool Valid() { if (Monitor) return true; GetWindowThreadProcessId(Handle, out uint pid); return IsWindow(Handle) && pid == ProcessId; }
        public override string ToString() => Title;
    }
    static IDirect3DDevice CreateDevice() {
        IntPtr d3d = IntPtr.Zero, context = IntPtr.Zero, dxgi = IntPtr.Zero, inspectable = IntPtr.Zero;
        try {
            Marshal.ThrowExceptionForHR(D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x20, IntPtr.Zero, 0, 7, out d3d, out _, out context));
            var iid = new Guid("54ec77fa-1377-44e6-8c32-88fd5f44c84c");
            Marshal.ThrowExceptionForHR(Marshal.QueryInterface(d3d, in iid, out dxgi));
            Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgi, out inspectable));
            return MarshalInterface<IDirect3DDevice>.FromAbi(inspectable);
        } finally {
            foreach (var pointer in new[] { inspectable, dxgi, context, d3d }) if (pointer != IntPtr.Zero) Marshal.Release(pointer);
        }
    }
    static GraphicsCaptureItem CaptureItem(IntPtr handle, bool monitor) {
        using (var factory = ActivationFactory.Get("Windows.Graphics.Capture.GraphicsCaptureItem", new Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"))) {
            var method = Marshal.GetDelegateForFunctionPointer<CreateItem>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(factory.ThisPtr), (monitor ? 4 : 3) * IntPtr.Size));
            var iid = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
            Marshal.ThrowExceptionForHR(method(factory.ThisPtr, handle, ref iid, out IntPtr result));
            try { return MarshalInspectable<GraphicsCaptureItem>.FromAbi(result); }
            finally { Marshal.Release(result); }
        }
    }
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int CreateItem(IntPtr self, IntPtr handle, ref Guid iid, out IntPtr item);
    [ComImport, Guid("5B0D3235-4DBA-4D44-865E-8F1D0E4FD04D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMemoryBufferByteAccess { void GetBuffer(out IntPtr pointer, out uint capacity); }
    delegate bool EnumWindowsCallback(IntPtr handle, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsCallback callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr handle);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr handle, int command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr handle, uint command);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr handle, StringBuilder title, int length);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point point, uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr handle, int attribute, out int value, int size);
    [DllImport("d3d11.dll")] static extern int D3D11CreateDevice(IntPtr adapter, uint driver, IntPtr software, uint flags, IntPtr levels, uint count, uint sdk, out IntPtr device, out uint level, out IntPtr context);
    [DllImport("d3d11.dll")] static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr device, out IntPtr inspectable);
}
