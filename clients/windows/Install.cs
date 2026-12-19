using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Windows.Forms;
[assembly: AssemblyVersion("0.2.0.0")]
class Install {
    [STAThread] static void Main(string[] args) {
        if (args.Length == 1 && args[0] == "--version") return;
        try {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Sesli");
            Directory.CreateDirectory(dir);
            using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using (var zip = new ZipArchive(input, ZipArchiveMode.Read)) {
                foreach (var entry in zip.Entries) {
                    string path = Path.GetFullPath(Path.Combine(dir, entry.FullName));
                    if (!path.StartsWith(dir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("Geçersiz paket yolu.");
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using (var source = entry.Open()) using (var target = File.Create(path)) source.CopyTo(target);
                }
            }
            string targetExe = Path.Combine(dir, "Sesli.exe");
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            foreach (var folder in new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }) {
                dynamic shortcut = shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(folder), "Sesli.lnk"));
                shortcut.TargetPath = targetExe; shortcut.WorkingDirectory = dir; shortcut.Save();
            }
            Process.Start(targetExe);
        } catch (Exception error) { MessageBox.Show("Kurulum tamamlanamadı. Açık Sesli uygulamasını kapatıp tekrar dene. " + error.Message, "Sesli"); Environment.ExitCode = 1; }
    }
}
