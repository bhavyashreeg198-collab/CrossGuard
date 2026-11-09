Add-Type -AssemblyName System.IO.Compression.FileSystem

$sourceDir = "C:\Users\Bhavyashree\Desktop\CrossGuard-SOC-Platform"
$zipPath = "C:\Users\Bhavyashree\Desktop\CrossGuard-SOC-Platform.zip"
$tempStaging = Join-Path $env:TEMP "CrossGuard-Stage"

if (Test-Path $tempStaging) { Remove-Item -Recurse -Force $tempStaging }
New-Item -ItemType Directory -Path $tempStaging | Out-Null

# Copy source files excluding node_modules, .git, and .gemini
Get-ChildItem -Path $sourceDir -Exclude "node_modules", ".git", ".gemini" | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $tempStaging -Recurse -Force
}

if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
[System.IO.Compression.ZipFile]::CreateFromDirectory($tempStaging, $zipPath)
Remove-Item -Recurse -Force $tempStaging

$fi = Get-Item $zipPath
Write-Output "ZIP CREATED SUCCESSFULLY: $($fi.FullName) ($([math]::Round($fi.Length / 1MB, 2)) MB)"
