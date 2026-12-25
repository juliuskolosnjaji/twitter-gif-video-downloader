# Builds distributable .zip packages for Chrome and Firefox from extension/.
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$SrcDir = Join-Path $RootDir "extension"
$DistDir = Join-Path $RootDir "dist"

$manifestContent = Get-Content (Join-Path $SrcDir "manifest.json") -Raw
$version = ([regex]::Match($manifestContent, '"version"\s*:\s*"([^"]+)"')).Groups[1].Value

if (Test-Path $DistDir) { Remove-Item -Recurse -Force $DistDir }
New-Item -ItemType Directory -Force -Path "$DistDir\chrome" | Out-Null
New-Item -ItemType Directory -Force -Path "$DistDir\firefox" | Out-Null

$commonFiles = @("background.js", "content.js", "content.css", "offscreen.html", "offscreen.js", "popup.html", "popup.js", "icons", "lib")

# --- Chrome package ---
foreach ($f in $commonFiles) {
    Copy-Item -Recurse (Join-Path $SrcDir $f) "$DistDir\chrome\"
}
Copy-Item (Join-Path $SrcDir "manifest.json") "$DistDir\chrome\manifest.json"
$chromeZip = "$DistDir\twitter-video-gif-downloader-chrome-v$version.zip"
Compress-Archive -Path "$DistDir\chrome\*" -DestinationPath $chromeZip -Force

# --- Firefox package (no offscreen doc, uses background-firefox.js) ---
foreach ($f in $commonFiles) {
    if ($f -eq "background.js" -or $f -eq "offscreen.html" -or $f -eq "offscreen.js") { continue }
    Copy-Item -Recurse (Join-Path $SrcDir $f) "$DistDir\firefox\"
}
Copy-Item (Join-Path $SrcDir "background-firefox.js") "$DistDir\firefox\background-firefox.js"
Copy-Item (Join-Path $SrcDir "manifest-firefox.json") "$DistDir\firefox\manifest.json"
$firefoxZip = "$DistDir\twitter-video-gif-downloader-firefox-v$version.zip"
Compress-Archive -Path "$DistDir\firefox\*" -DestinationPath $firefoxZip -Force

Write-Host "Built:"
Write-Host "  $chromeZip"
Write-Host "  $firefoxZip"
