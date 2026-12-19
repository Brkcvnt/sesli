$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Split-Path (Split-Path (Get-Command javac).Source) }
if (-not $env:SESLI_KEYSTORE) { $env:SESLI_KEYSTORE = Join-Path $env:USERPROFILE '.sesli/android-signing/release.jks' }
if (-not $env:SESLI_STORE_PASSWORD) { $env:SESLI_STORE_PASSWORD = (Get-Content -LiteralPath (Join-Path $env:USERPROFILE '.sesli/android-signing/password.txt') -Raw).Trim() }
$androidTools=Join-Path $env:LOCALAPPDATA 'Android/Sdk/build-tools/36.0.0'
$androidJar=Join-Path $env:LOCALAPPDATA 'Android/Sdk/platforms/android-37.0/android.jar'
$destination=Join-Path $PSScriptRoot '../../packages/Sesli-Android.apk'
$work=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory "$work/classes","$work/dex" | Out-Null
New-Item -ItemType Directory -Path (Split-Path $destination) -Force | Out-Null
& "$env:JAVA_HOME/bin/javac.exe" --release 8 -encoding UTF-8 -classpath $androidJar -d "$work/classes" "$PSScriptRoot/Main.java"
& "$env:JAVA_HOME/bin/jar.exe" cf "$work/code.jar" -C "$work/classes" .
& "$env:JAVA_HOME/bin/java.exe" -cp "$androidTools/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $androidJar --output "$work/dex" "$work/code.jar"
& "$androidTools/aapt2.exe" link -I $androidJar --manifest "$PSScriptRoot/AndroidManifest.xml" -o "$work/base.apk"
& "$env:JAVA_HOME/bin/jar.exe" uf "$work/base.apk" -C "$work/dex" classes.dex
& "$androidTools/zipalign.exe" -f 4 "$work/base.apk" "$work/aligned.apk"
& "$env:JAVA_HOME/bin/java.exe" -jar "$androidTools/lib/apksigner.jar" sign --ks $env:SESLI_KEYSTORE --ks-pass env:SESLI_STORE_PASSWORD --out $destination "$work/aligned.apk"
& "$env:JAVA_HOME/bin/java.exe" -jar "$androidTools/lib/apksigner.jar" verify --verbose $destination
