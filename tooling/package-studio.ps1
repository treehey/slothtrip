$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$studio = Join-Path $root 'apps/studio/dist'
$output = Join-Path $root 'dist'
[IO.Directory]::CreateDirectory($output) | Out-Null

# Allow only the built site and the portable launcher into the Windows archive.
$stream = [IO.MemoryStream]::new()
try {
  $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create, $true)
  try {
    $files = [ordered]@{
      '启动 SlothTrip.cmd' = Join-Path $root '启动 SlothTrip.cmd'
      'tooling/serve-studio.mjs' = Join-Path $PSScriptRoot 'serve-studio.mjs'
      '使用说明.txt' = Join-Path $PSScriptRoot '使用说明.txt'
      'app/index.html' = Join-Path $studio 'index.html'
      'app/sloth.svg' = Join-Path $studio 'sloth.svg'
    }
    Get-ChildItem -LiteralPath (Join-Path $studio 'assets') -File | Where-Object {
      $_.Extension -in '.js', '.css' -or $_.Name -match '^(west-lake-[a-zA-Z0-9_-]+\.json|world-places-[a-zA-Z0-9_-]+\.bin|credits-[a-zA-Z0-9_-]+\.txt)$'
    } | ForEach-Object { $files["app/assets/$($_.Name)"] = $_.FullName }
    foreach ($entry in $files.GetEnumerator()) {
      [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $entry.Value, "SlothTrip/$($entry.Key)") | Out-Null
    }
  } finally {
    $zip.Dispose()
  }
  $path = Join-Path $output 'SlothTrip.zip'
  [IO.File]::WriteAllBytes($path, $stream.ToArray())
  Write-Output $path
} finally {
  $stream.Dispose()
}
