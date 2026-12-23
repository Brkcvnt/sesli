param([switch]$SkipAudioSelfTest, [ValidateSet('win-x64','win-arm64')][string]$Runtime = 'win-x64')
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
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'NAudio-LICENSE.txt') -Destination $output
$nuget = $env:NUGET_PACKAGES
if (-not $nuget) { $nuget = Join-Path $env:USERPROFILE '.nuget/packages' }
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/LICENSE.txt') -Destination (Join-Path $output 'WebView2-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/NOTICE.txt') -Destination (Join-Path $output 'WebView2-NOTICE.txt')
$payload = Join-Path $work 'payload.zip'
Compress-Archive -Path (Join-Path $output '*') -DestinationPath $payload
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:anycpu /utf8output ('/win32icon:' + (Join-Path $root 'public/favicon.ico')) /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:Microsoft.CSharp.dll ('/resource:' + $payload + ',payload') ('/out:' + $installer) (Join-Path $PSScriptRoot 'Install.cs')
if ($LASTEXITCODE -ne 0) { throw 'Windows kurulumu derlenemedi.' }
if ($Runtime -eq ('win-' + [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant())) {
    $updateCheck = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--updater-self-test' -WindowStyle Hidden -Wait -PassThru
    if ($updateCheck.ExitCode -ne 0) { throw 'Windows güncelleme öz denetimi başarısız.' }
}
if (-not $SkipAudioSelfTest -and $Runtime -eq ('win-' + [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant())) {
    $check = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
    if ($check.ExitCode -ne 0) { throw 'Windows sistem sesi öz denetimi başarısız.' }
}
Write-Output $installer
