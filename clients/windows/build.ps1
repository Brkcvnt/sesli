param([switch]$SkipAudioSelfTest)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$work = Join-Path $env:TEMP ('sesli-win-' + [Guid]::NewGuid().ToString('N'))
$output = Join-Path $work 'app'
New-Item -ItemType Directory -Path $output,(Join-Path $root 'packages') -Force | Out-Null
$dotnet = (Get-Command dotnet -ErrorAction SilentlyContinue).Source
$localSdk = Join-Path $env:TEMP 'sesli-dotnet/dotnet.exe'
if (Test-Path -LiteralPath $localSdk) { $dotnet = $localSdk }
if (-not $dotnet) { throw '.NET 9 SDK gerekli.' }
& $dotnet publish (Join-Path $PSScriptRoot 'Sesli.csproj') -c Release -o $output --nologo
if ($LASTEXITCODE -ne 0) { throw 'Windows uygulaması derlenemedi.' }
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination $output
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/naudio/NAudio/v3.0.0/LICENSE' -OutFile (Join-Path $output 'NAudio-LICENSE.txt')
$nuget = $env:NUGET_PACKAGES
if (-not $nuget) { $nuget = Join-Path $env:USERPROFILE '.nuget/packages' }
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/LICENSE.txt') -Destination (Join-Path $output 'WebView2-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $nuget 'microsoft.web.webview2/1.0.2903.40/NOTICE.txt') -Destination (Join-Path $output 'WebView2-NOTICE.txt')
$payload = Join-Path $work 'payload.zip'
Compress-Archive -Path (Join-Path $output '*') -DestinationPath $payload
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /utf8output /r:System.Windows.Forms.dll /r:System.IO.Compression.dll /r:Microsoft.CSharp.dll ('/resource:' + $payload + ',payload') ('/out:' + (Join-Path $root 'packages/Sesli-Kurulum.exe')) (Join-Path $PSScriptRoot 'Install.cs')
if ($LASTEXITCODE -ne 0) { throw 'Windows kurulumu derlenemedi.' }
if (-not $SkipAudioSelfTest) {
    $check = Start-Process -FilePath (Join-Path $output 'Sesli.exe') -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
    if ($check.ExitCode -ne 0) { throw 'Windows sistem sesi öz denetimi başarısız.' }
}
Write-Output (Join-Path $root 'packages/Sesli-Kurulum.exe')
