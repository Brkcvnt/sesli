param(
  [string]$PgBin = (Join-Path $env:TEMP 'sesli-postgres-17.12\pgsql\bin'),
  [switch]$All
)
$ErrorActionPreference = 'Stop'
foreach ($name in 'initdb.exe','pg_ctl.exe','createdb.exe','psql.exe') {
  if (!(Test-Path -LiteralPath (Join-Path $PgBin $name))) { throw "PostgreSQL aracı bulunamadı: $name. -PgBin ile bin klasörünü belirt." }
}
$temporary = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$work = Join-Path $temporary ('sesli-pg-check-' + [Guid]::NewGuid().ToString('N'))
$data = Join-Path $work 'data'
$passwordFile = Join-Path $work 'password.txt'
$oldUrl = $env:TEST_DATABASE_URL
$oldPassword = $env:PGPASSWORD
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$started = $false
New-Item -ItemType Directory -Path $work | Out-Null
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $random.GetBytes($bytes) } finally { $random.Dispose() }
  $password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
  [IO.File]::WriteAllText($passwordFile, $password)
  & (Join-Path $PgBin 'initdb.exe') -D $data -U sesli_test --pwfile=$passwordFile --auth=scram-sha-256 --encoding=UTF8 --locale=C *> (Join-Path $work 'init.log')
  if ($LASTEXITCODE) { throw 'Test kümesi oluşturulamadı.' }
  Remove-Item -LiteralPath $passwordFile
  $started = $true
  & (Join-Path $PgBin 'pg_ctl.exe') -D $data -l (Join-Path $work 'postgres.log') -o "-h 127.0.0.1 -p $port" -w start
  if ($LASTEXITCODE) { throw 'Test PostgreSQL başlatılamadı.' }
  $env:PGPASSWORD = $password
  # Verify this is our freshly created cluster before creating or testing a database.
  $directory = & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $port -U sesli_test -d postgres -Atc 'SHOW data_directory'
  if ($LASTEXITCODE -or [IO.Path]::GetFullPath($directory.Trim()) -ne [IO.Path]::GetFullPath($data)) { throw 'Test kümesi yolu doğrulanamadı.' }
  & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $port -U sesli_test sesli_test
  if ($LASTEXITCODE) { throw 'Test veritabanı oluşturulamadı.' }
  $env:TEST_DATABASE_URL = "postgresql://sesli_test:${password}@127.0.0.1:${port}/sesli_test"
  Write-Host "Yalıtılmış PostgreSQL: 127.0.0.1:$port / sesli_test"
  if ($All) { & npm test } else { & node --test test/postgres.test.js }
  if ($LASTEXITCODE) { throw 'PostgreSQL testleri başarısız.' }
} finally {
  $env:TEST_DATABASE_URL = $oldUrl
  $env:PGPASSWORD = $oldPassword
  Pop-Location
  if ($started -and (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid'))) {
    & (Join-Path $PgBin 'pg_ctl.exe') -D $data -m fast -w stop
    if ($LASTEXITCODE) { throw "Test sunucusu kapatılamadı; veri klasörü korundu: $work" }
  }
  $resolved = [IO.Path]::GetFullPath($work)
  if ([IO.Path]::GetDirectoryName($resolved) -ne $temporary.TrimEnd('\') -or [IO.Path]::GetFileName($resolved) -notmatch '^sesli-pg-check-[a-f0-9]{32}$') { throw 'Geçici klasör temizleme yolu doğrulanamadı.' }
  Remove-Item -LiteralPath $resolved -Recurse -Force
}
