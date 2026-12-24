$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Split-Path (Split-Path (Get-Command javac).Source) }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android/Sdk' }
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
if ((& $adb -e get-state 2>$null) -ne 'device') { throw 'İngilizce Android 15 emülatörünü önce başlat.' }
& (Join-Path $PSScriptRoot 'gradlew.bat') -p $PSScriptRoot assembleDebug assembleDebugAndroidTest --no-daemon
if ($LASTEXITCODE -ne 0) { throw 'Test APK dosyaları derlenemedi.' }
& $adb -e install -r (Join-Path $PSScriptRoot 'build/outputs/apk/debug/Sesli-debug.apk')
& $adb -e install -r (Join-Path $PSScriptRoot 'build/outputs/apk/androidTest/debug/Sesli-debug-androidTest.apk')
$result = & $adb -e shell am instrument -w -r io.github.brkcvnt.sesli.test/io.github.brkcvnt.sesli.ScreenCaptureTest
$result | Write-Output
if ($LASTEXITCODE -ne 0 -or $result -notcontains 'INSTRUMENTATION_RESULT: passed=true') { throw 'Android gerçek ekran/ses entegrasyonu başarısız.' }
