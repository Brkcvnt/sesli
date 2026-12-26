using System;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

static class Updates {
    internal sealed class Package {
        public Version Version;
        public string Url, Hash;
        public long Size;
    }
    internal static Package Parse(JsonElement value, string platform) {
        string version = value.GetProperty("version").GetString();
        if (!Regex.IsMatch(version ?? "", @"^\d{1,6}\.\d{1,6}\.\d{1,6}$")) throw new Exception("Geçersiz sürüm.");
        var asset = value.GetProperty("assets").GetProperty(platform);
        string file = platform == "windows-arm64" ? "Sesli-Kurulum-ARM64.exe" : "Sesli-Kurulum.exe";
        var package = new Package { Version = Version.Parse(version), Url = asset.GetProperty("url").GetString(), Hash = asset.GetProperty("sha256").GetString(), Size = asset.GetProperty("size").GetInt64() };
        if (package.Url != "https://github.com/Brkcvnt/sesli/releases/download/v" + version + "/" + file || !Regex.IsMatch(package.Hash ?? "", "^[a-f0-9]{64}$") || package.Size < 1 || package.Size > 536870912)
            throw new Exception("Güncelleme paketi doğrulanamadı.");
        return package;
    }
    internal static async Task Verify(string file, Package package) {
        using (var input = File.OpenRead(file)) {
            if (input.Length != package.Size || !Convert.ToHexString(await SHA256.HashDataAsync(input)).Equals(package.Hash, StringComparison.OrdinalIgnoreCase))
                throw new Exception("İndirilen dosya doğrulanamadı. Kurulum başlatılmadı.");
        }
    }
    internal static async Task<Package> Latest(string origin, string platform) {
        using (var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) })
        using (var document = JsonDocument.Parse(await http.GetStringAsync(origin + "/api/updates"))) {
            var package = Parse(document.RootElement, platform);
            string file = platform == "windows-arm64" ? "Sesli-Kurulum-ARM64.exe" : "Sesli-Kurulum.exe";
            VerifySignature(package, file, document.RootElement.GetProperty("assets").GetProperty(platform).GetProperty("signature").GetString());
            return package;
        }
    }
    internal static void VerifySignature(Package package, string file, string encoded) {
            if (!Regex.IsMatch(encoded ?? "", @"\A[A-Za-z0-9+/]{86}==\z")) throw new Exception("Geçersiz güncelleme imza biçimi.");
            var signature = Convert.FromBase64String(encoded);
            var signer = new Org.BouncyCastle.Crypto.Signers.Ed25519Signer();
            signer.Init(false, new Org.BouncyCastle.Crypto.Parameters.Ed25519PublicKeyParameters(Convert.FromBase64String("q/x5UF82y8pReC4qk/jgdjmtPFYJDAbDDtYMz5Wond0="), 0));
            byte[] payload = System.Text.Encoding.UTF8.GetBytes(package.Version.ToString(3) + "\n" + file + "\n" + package.Size.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\n" + package.Hash + "\n");
            signer.BlockUpdate(payload, 0, payload.Length);
            if (!signer.VerifySignature(signature)) throw new Exception("Güncelleme imzası doğrulanamadı. Kurulum başlatılmadı.");
    }
    internal static async Task<string> Download(Package package, Action<int> progress) {
        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Sesli", "Updates");
        Directory.CreateDirectory(directory);
        string file = Path.Combine(directory, "Sesli-" + package.Version + "-" + Guid.NewGuid().ToString("N") + ".exe");
        bool created = false;
        try {
            using (var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(5)))
            using (var http = new HttpClient())
            using (var response = await http.GetAsync(package.Url, HttpCompletionOption.ResponseHeadersRead, timeout.Token)) {
                response.EnsureSuccessStatusCode();
                if (response.Content.Headers.ContentLength is long length && length != package.Size) throw new Exception("Paket boyutu uyuşmuyor.");
                using (var input = await response.Content.ReadAsStreamAsync(timeout.Token))
                using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true)) {
                    created = true;
                    var buffer = new byte[81920]; long total = 0; int previous = -1, count;
                    while ((count = await input.ReadAsync(buffer, timeout.Token)) > 0) {
                        total += count;
                        if (total > package.Size) throw new Exception("Paket beklenenden büyük.");
                        await output.WriteAsync(buffer.AsMemory(0, count), timeout.Token);
                        int percent = (int)(total * 100 / package.Size);
                        if (percent != previous) { previous = percent; progress(percent); }
                    }
                }
            }
            await Verify(file, package);
            File.WriteAllText(file + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=" + package.Url + "\r\n");
            string installer = Path.Combine(directory, "Sesli-Update.exe");
            File.Move(file, installer, true);
            return installer;
        } catch { if (created && File.Exists(file)) File.Delete(file); throw; }
    }
    internal static void SelfTest() {
        const string hash = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        string json = "{\"version\":\"0.4.1\",\"assets\":{\"windows-x64\":{\"url\":\"https://github.com/Brkcvnt/sesli/releases/download/v0.4.1/Sesli-Kurulum.exe\",\"sha256\":\"" + hash + "\",\"size\":3}}}";
        using (var document = JsonDocument.Parse(json)) {
            if (Parse(document.RootElement, "windows-x64").Version != new Version(0,4,1)) throw new Exception("Sürüm kontrolü başarısız.");
        }
        using (var document = JsonDocument.Parse(json.Replace("github.com/Brkcvnt/sesli", "example.com/other"))) {
            bool rejected = false; try { Parse(document.RootElement, "windows-x64"); } catch { rejected = true; }
            if (!rejected) throw new Exception("Yabancı paket reddedilmedi.");
        }
        string file = Path.GetTempFileName();
        try {
            File.WriteAllBytes(file, new byte[]{1,2,3});
            var package = new Package { Size = 3, Hash = Convert.ToHexString(SHA256.HashData(new byte[]{1,2,3})).ToLowerInvariant() };
            Verify(file, package).GetAwaiter().GetResult();
            package.Version = new Version(0,4,1);
            VerifySignature(package, "Sesli-Kurulum.exe", "zYFkPg/p7AtUdoN6L/ibJ1ZuWSENW+FDl4Obs457i16Bi5plVo/Z6WKUPzokuut3xFifMpL7S/zp2An+Jt39BA==");
            bool badFormat = false;
            try { VerifySignature(package, "Sesli-Kurulum.exe", "zYFkPg/p7AtUdoN6L/ibJ1ZuWSENW+FDl4Obs457i16Bi5plVo/Z6WKUPzokuut3xFifMpL7S/zp2An+Jt39BA==\n"); } catch { badFormat = true; }
            if (!badFormat) throw new Exception("Hatalı imza biçimi reddedilmedi.");
            package.Hash = hash;
            bool badSignature = false;
            try { VerifySignature(package, "Sesli-Kurulum.exe", "zYFkPg/p7AtUdoN6L/ibJ1ZuWSENW+FDl4Obs457i16Bi5plVo/Z6WKUPzokuut3xFifMpL7S/zp2An+Jt39BA=="); } catch { badSignature = true; }
            if (!badSignature) throw new Exception("Değiştirilmiş imzalı paket reddedilmedi.");
            bool rejected = false; try { Verify(file, package).GetAwaiter().GetResult(); } catch { rejected = true; }
            if (!rejected) throw new Exception("Bozuk paket reddedilmedi.");
        } finally { File.Delete(file); }
    }
}
