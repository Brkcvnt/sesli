$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Split-Path (Split-Path (Get-Command javac).Source) }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
if (-not $env:SESLI_KEYSTORE) { $env:SESLI_KEYSTORE = Join-Path $env:USERPROFILE '.sesli/android-signing/release.jks' }
if (-not $env:SESLI_STORE_PASSWORD) { $env:SESLI_STORE_PASSWORD = (Get-Content -LiteralPath (Join-Path $env:USERPROFILE '.sesli/android-signing/password.txt') -Raw).Trim() }
if (-not (Test-Path -LiteralPath $env:SESLI_KEYSTORE)) { throw 'Kalıcı Android imza anahtarı bulunamadı.' }
& (Join-Path $PSScriptRoot 'gradlew.bat') -p $PSScriptRoot assembleRelease --no-daemon
if ($LASTEXITCODE -ne 0) { throw 'Android derlemesi başarısız.' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$package = Join-Path $root 'packages/Sesli-Android.apk'
New-Item -ItemType Directory (Split-Path $package) -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'build/outputs/apk/release/Sesli-release.apk') -Destination $package
$signer = Get-ChildItem (Join-Path $env:ANDROID_HOME 'build-tools') -Filter apksigner.bat -Recurse | Sort-Object FullName | Select-Object -Last 1
if (-not $signer) { throw 'Android apksigner bulunamadı.' }
& $signer.FullName verify --verbose $package
if ($LASTEXITCODE -ne 0) { throw 'APK imzası doğrulanamadı.' }
Copy-Item -LiteralPath $package -Destination (Join-Path $root 'public/downloads/Sesli.apk')
Write-Output $package
