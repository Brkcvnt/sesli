param([switch]$SkipAudioSelfTest, [switch]$SkipScreenSelfTest, [ValidateSet('win-x64','win-arm64')][string]$Runtime = 'win-x64')
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$work = Join-Path $env:TEMP ('sesli-win-' + [Guid]::NewGuid().ToString('N'))
$output = Join-Path $work 'app'
$installer = Join-Path $root $(if ($Runtime -eq 'win-arm64') { 'packages/Sesli-Kurulum-ARM64.exe' } else { 'packages/Sesli-Kurulum.exe' })
New-Item -ItemType Directory -Path $output,(Join-Path $root 'packages') -Force | Out-Null
$dotnet = (Get-Command dotnet -ErrorAction SilentlyContinue).Source
$localSdk = Join-Path $env:TEMP 'sesli-dotnet/dotnet.exe'
if (Test-Path -LiteralPath $localSdk) { $dotnet = $localSdk }
if (-not $dotnet) { throw '.NET 9 SDK gerekli.' }
& $dotnet publish (Join-Path $PSScriptRoot 'Sesli.csproj') -r $Runtime -c Release -o $output --nologo
if ($LASTEXITCODE -ne 0) { throw 'Windows uygulaması derlenemedi.' }
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination $output
$appInfo = [Diagnostics.FileVersionInfo]::GetVersionInfo((Join-Path $output 'Sesli.exe'))
Copy-Item -LiteralPath (Join-Path $root 'public/favicon.ico') -Destination (Join-Path $output ('Sesli-' + $appInfo.FileVersion + '.ico'))
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'NAudio-LICENSE.txt') -Destination $output
$nuget = $env:NUGET_PACKAGES
if (-not $nuget) { $nuget = Join-Path $env:USERPROFILE '.nuget/packages' }
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/LICENSE.txt') -Destination (Join-Path $output 'WebView2-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/NOTICE.txt') -Destination (Join-Path $output 'WebView2-NOTICE.txt')
$payload = Join-Path $work 'payload.zip'
Compress-Archive -Path (Join-Path $output '*') -DestinationPath $payload
$policy = New-Object System.Xml.XmlDocument
$policy.XmlResolver = $null
$html = Get-Content -LiteralPath (Join-Path $root 'site/gizlilik.html') -Raw -Encoding UTF8
$policy.LoadXml(($html -replace '<!doctype html>', ''))
$paragraphs = $policy.SelectNodes('/html/body/main/*') | ForEach-Object { $_.InnerText.Trim() -replace '\s+', ' ' }
if (-not $paragraphs) { throw 'Kurulum için gizlilik metni bulunamadı.' }
$links = $policy.SelectNodes('/html/body/main//a[starts-with(@href,"https://")]') | ForEach-Object { $_.href }
$privacy = Join-Path $work 'privacy.txt'
Set-Content -LiteralPath $privacy -Encoding UTF8 -Value (($paragraphs -join "`r`n`r`n") + "`r`n`r`n" + ($links -join "`r`n"))
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:anycpu /utf8output ('/win32icon:' + (Join-Path $root 'public/favicon.ico')) /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:Microsoft.CSharp.dll ('/resource:' + $payload + ',payload') ('/resource:' + $privacy + ',privacy') ('/out:' + $installer) (Join-Path $PSScriptRoot 'Install.cs')
if ($LASTEXITCODE -ne 0) { throw 'Windows kurulumu derlenemedi.' }
$setupInfo = [Diagnostics.FileVersionInfo]::GetVersionInfo($installer)
if ($appInfo.ProductName -cne 'Sesli' -or $setupInfo.ProductName -cne 'Sesli' -or
    -not $appInfo.ProductVersion -or $appInfo.ProductVersion -cne $setupInfo.ProductVersion) {
    throw 'Windows uygulaması ve kurucunun ürün adları veya sürümleri eşleşmiyor.'
}
if ($Runtime -eq ('win-' + [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant())) {
    $iconCheck = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--icon-self-test' -WindowStyle Hidden -Wait -PassThru
    if ($iconCheck.ExitCode -ne 0) { throw 'Windows simge şeffaflığı öz denetimi başarısız.' }
    $updateCheck = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--updater-self-test' -WindowStyle Hidden -Wait -PassThru
    if ($updateCheck.ExitCode -ne 0) { throw 'Windows güncelleme öz denetimi başarısız.' }
    $screenCheck = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList $(if ($SkipScreenSelfTest) { '--screen-settings-self-test' } else { '--screen-self-test' }) -WindowStyle Hidden -Wait -PassThru
    if ($screenCheck.ExitCode -ne 0) { throw 'Windows yerel ekran yakalama öz denetimi başarısız.' }
}
if (-not $SkipAudioSelfTest -and $Runtime -eq ('win-' + [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant())) {
    $check = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
    if ($check.ExitCode -ne 0) { throw 'Windows sistem sesi öz denetimi başarısız.' }
}
Write-Output $installer
