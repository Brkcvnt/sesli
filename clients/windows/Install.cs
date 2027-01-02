using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Win32;
[assembly: AssemblyProduct("Sesli")]
[assembly: AssemblyVersion("0.5.9.0")]
class Install {
    const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Sesli";
    static string InstallDirectory { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Sesli"); } }
    static string PayloadPath(string directory, string entry) {
        string path = Path.GetFullPath(Path.Combine(directory, entry));
        if (!path.StartsWith(directory + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("Geçersiz paket yolu.");
        return path;
    }
    static bool ConfirmSetup(ref bool autoCheckUpdates, out bool launch) {
        Application.EnableVisualStyles();
        using (var policy = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("privacy")))
        using (var form = new Form { Text = "Sesli kurulumu ve gizlilik", StartPosition = FormStartPosition.CenterScreen,
            Width = 680, Height = 540, MinimumSize = new System.Drawing.Size(450, 390),
            Font = System.Drawing.SystemFonts.MessageBoxFont, Padding = new Padding(16) }) {
            var text = new TextBox { AccessibleName = "Gizlilik politikası", Text = policy.ReadToEnd(),
                ReadOnly = true, Multiline = true, ScrollBars = ScrollBars.Vertical, Dock = DockStyle.Fill };
            var updates = new CheckBox { Text = "Açılışta yeni sürümleri kontrol et", Checked = autoCheckUpdates, AutoSize = true, Dock = DockStyle.Bottom };
            var start = new CheckBox { Text = "Kurulumdan sonra Sesli’yi aç ve hizmete bağlan", Checked = true, AutoSize = true, Dock = DockStyle.Bottom };
            var cancel = new Button { Text = "Vazgeç", DialogResult = DialogResult.Cancel, AutoSize = true };
            var install = new Button { Text = "Kur", DialogResult = DialogResult.OK, AutoSize = true };
            var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, FlowDirection = FlowDirection.RightToLeft };
            buttons.Controls.AddRange(new Control[] { install, cancel });
            form.CancelButton = cancel;
            form.Controls.Add(text);
            form.Controls.Add(new Label { Text = "Masaüstüne ve Başlat menüsüne kısayol eklenir. Sesli’yi Windows Ayarları → Uygulamalar bölümünden kaldırabilirsin. Kaldırma işlemi hesabını ve cihazındaki tarayıcı profilini korur.",
                AutoSize = true, MaximumSize = new System.Drawing.Size(380, 0), Dock = DockStyle.Bottom, Padding = new Padding(0, 10, 0, 10) });
            form.Controls.Add(updates);
            form.Controls.Add(start);
            form.Controls.Add(buttons);
            bool confirmed = form.ShowDialog() == DialogResult.OK;
            autoCheckUpdates = updates.Checked;
            launch = start.Checked;
            return confirmed;
        }
    }
    static void Uninstall() {
        string directory = InstallDirectory;
        if (MessageBox.Show("Sesli uygulaması kaldırılsın mı? Hesap ve tarayıcı profili korunacak.", "Sesli", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
        using (var zip = new ZipArchive(input, ZipArchiveMode.Read)) {
            foreach (var entry in zip.Entries) {
                string path = PayloadPath(directory, entry.FullName);
                if (!String.IsNullOrEmpty(entry.Name) && File.Exists(path)) File.Delete(path);
            }
        }
        foreach (var folder in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }) {
            string shortcut = Path.Combine(Environment.GetFolderPath(folder), "Sesli.lnk");
            if (File.Exists(shortcut)) File.Delete(shortcut);
        }
        string uninstaller = Path.Combine(directory, "Uninstall.exe");
        if (File.Exists(uninstaller)) File.Delete(uninstaller);
        Registry.CurrentUser.DeleteSubKeyTree(RegistryPath, false);
        if (Directory.Exists(directory)) {
            var folders = Directory.GetDirectories(directory, "*", SearchOption.AllDirectories);
            Array.Sort(folders, (a,b) => b.Length.CompareTo(a.Length));
            foreach (string folder in folders) if (Directory.GetFileSystemEntries(folder).Length == 0) Directory.Delete(folder);
            if (Directory.GetFileSystemEntries(directory).Length == 0) Directory.Delete(directory);
        }
        MessageBox.Show("Sesli kaldırıldı. Hesap ve profil verileri korunuyor.", "Sesli");
    }
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--version") return;
        try {
            bool updating = args.Length == 2 && args[0] == "--wait-for";
            if (updating) {
                int parent;
                if (!Int32.TryParse(args[1], out parent) || parent <= 0) throw new Exception("Geçersiz uygulama işlemi.");
                try { using (var process = Process.GetProcessById(parent)) if (!process.WaitForExit(15000)) throw new Exception("Önce açık Sesli uygulamasını kapat."); }
                catch (ArgumentException) { }
            }
            if (args.Length == 1 && args[0] == "--uninstall") {
                string helper = Path.Combine(Path.GetTempPath(), "Sesli-Uninstall-" + Guid.NewGuid().ToString("N") + ".exe");
                File.Copy(Assembly.GetExecutingAssembly().Location, helper);
                Process.Start(helper, "--remove"); return;
            }
            if (args.Length == 1 && args[0] == "--remove") { Uninstall(); return; }
            string dir = InstallDirectory;
            object saved = Registry.GetValue(@"HKEY_CURRENT_USER\" + RegistryPath, "AutoCheckUpdates", null);
            bool autoCheckUpdates = !Object.Equals(saved, 0), launch = true;
            if ((!updating || saved == null || !File.Exists(Path.Combine(dir, "Sesli.exe"))) && !ConfirmSetup(ref autoCheckUpdates, out launch)) return;
            Directory.CreateDirectory(dir);
            using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using (var zip = new ZipArchive(input, ZipArchiveMode.Read)) {
                foreach (var entry in zip.Entries) {
                    string path = PayloadPath(dir, entry.FullName);
                    if (String.IsNullOrEmpty(entry.Name)) { Directory.CreateDirectory(path); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using (var source = entry.Open()) using (var target = File.Create(path)) source.CopyTo(target);
                }
            }
            string targetExe = Path.Combine(dir, "Sesli.exe");
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach (var folder in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }) {
                dynamic shortcut = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(folder), "Sesli.lnk"));
                try { shortcut.TargetPath = targetExe; shortcut.WorkingDirectory = dir; shortcut.IconLocation = Path.Combine(dir, "Sesli-" + Assembly.GetExecutingAssembly().GetName().Version + ".ico"); shortcut.Save(); }
                finally { Marshal.FinalReleaseComObject(shortcut); }
            }
            Marshal.FinalReleaseComObject(shell);
            string uninstallExe = Path.Combine(dir, "Uninstall.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, uninstallExe, true);
            using (var key = Registry.CurrentUser.CreateSubKey(RegistryPath)) {
                key.SetValue("DisplayName", "Sesli");
                key.SetValue("DisplayIcon", Path.Combine(dir, "Sesli-" + Assembly.GetExecutingAssembly().GetName().Version + ".ico"));
                key.SetValue("DisplayVersion", Assembly.GetExecutingAssembly().GetName().Version.ToString());
                key.SetValue("Publisher", "Brkcvnt");
                key.SetValue("InstallLocation", dir);
                key.SetValue("UninstallString", "\"" + uninstallExe + "\" --uninstall");
                key.SetValue("NoModify", 1); key.SetValue("NoRepair", 1);
                key.SetValue("AutoCheckUpdates", autoCheckUpdates ? 1 : 0);
            }
            if (launch) Process.Start(targetExe);
        } catch (Exception error) { MessageBox.Show("Kurulum tamamlanamadı. Açık Sesli uygulamasını kapatıp tekrar dene. " + error.Message, "Sesli"); Environment.ExitCode = 1; }
    }
}
