$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$source = [Drawing.Image]::FromFile((Join-Path $root 'public/logo.png'))
function Save-IconPng($relative, [int]$size, [double]$scale = 1) {
    $target = Join-Path $root $relative
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    $bitmap = New-Object Drawing.Bitmap $size,$size
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.Clear([Drawing.Color]::Transparent)
        $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
        $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $factor = $size * $scale / [Math]::Max($source.Width, $source.Height)
        $width = [int]($source.Width * $factor); $height = [int]($source.Height * $factor)
        $graphics.DrawImage($source, [int](($size-$width)/2), [int](($size-$height)/2), $width, $height)
        $bitmap.Save($target, [Drawing.Imaging.ImageFormat]::Png)
    } finally { $graphics.Dispose(); $bitmap.Dispose() }
}
try {
    foreach ($point in @(@(0,0),@(($source.Width-1),0),@(0,($source.Height-1)),@(($source.Width-1),($source.Height-1)))) {
        if ($source.GetPixel($point[0],$point[1]).A -ne 0) { throw 'Kaynak logonun dört köşesi şeffaf olmalı.' }
    }
    Save-IconPng 'public/icon-512.png' 512
    foreach ($target in 'clients/linux/app/icon.png','site/icon-512.png') {
        Copy-Item (Join-Path $root 'public/icon-512.png') (Join-Path $root $target)
    }
    Save-IconPng 'docs/images/sesli-logo.png' 112
    Copy-Item (Join-Path $root 'docs/images/sesli-logo.png') (Join-Path $root 'docs/images/logo.png')
    Copy-Item (Join-Path $root 'public/logo.png') (Join-Path $root 'docs/images/sesli-logo-transparent.png')
    Save-IconPng 'clients/android/res/drawable-nodpi/logo.png' 432 0.72
    foreach ($density in @{mdpi=48; hdpi=72; xhdpi=96; xxhdpi=144; xxxhdpi=192}.GetEnumerator()) {
        Save-IconPng "clients/android/res/mipmap-$($density.Key)/ic_launcher.png" $density.Value
    }
    $images = @(foreach ($size in 16,24,32,48,64,128,256) {
        $temp = 'public/icon-temp.png'
        Save-IconPng $temp $size
        ,([IO.File]::ReadAllBytes((Join-Path $root $temp)))
    })
    $stream = [IO.File]::Create((Join-Path $root 'public/favicon.ico'))
    $writer = New-Object IO.BinaryWriter $stream
    try {
        $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]$images.Count)
        $offset = 6 + 16 * $images.Count; $index = 0
        foreach ($size in 16,24,32,48,64,128,256) {
            $dimension = [byte]$(if ($size -eq 256) { 0 } else { $size })
            $writer.Write($dimension); $writer.Write($dimension); $writer.Write([uint16]0)
            $writer.Write([uint16]1); $writer.Write([uint16]32)
            $writer.Write([uint32]$images[$index].Length); $writer.Write([uint32]$offset)
            $offset += $images[$index++].Length
        }
        foreach ($data in $images) { $writer.Write([byte[]]$data) }
    } finally { $writer.Dispose() }
    Copy-Item (Join-Path $root 'public/favicon.ico') (Join-Path $root 'site/favicon.ico')
} finally {
    $source.Dispose()
    Remove-Item -LiteralPath (Join-Path $root 'public/icon-temp.png') -ErrorAction SilentlyContinue
}
