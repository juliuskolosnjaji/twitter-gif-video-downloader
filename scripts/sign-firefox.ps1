# Signs the Firefox build via Mozilla's AMO API for self-distribution.
# Produces a permanently-installable .xpi (no dev-mode/temp-add-on needed).
#
# Requires env vars AMO_JWT_ISSUER and AMO_JWT_SECRET (from
# https://addons.mozilla.org/en-US/developers/addon/api/key/).
$ErrorActionPreference = "Stop"

if (-not $env:AMO_JWT_ISSUER -or -not $env:AMO_JWT_SECRET) {
    Write-Error "Set AMO_JWT_ISSUER and AMO_JWT_SECRET environment variables first."
    exit 1
}

$RootDir = Split-Path -Parent $PSScriptRoot
$SrcDir = Join-Path $RootDir "extension"
$BuildDir = Join-Path $RootDir "dist\firefox-src"
# Deliberately outside dist/ -- scripts/package.ps1 wipes dist/ on every run,
# and a signed .xpi can't be re-fetched by re-running this script (AMO
# rejects re-submitting the same version number).
$SignedDir = Join-Path $RootDir "release-assets"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null

$commonFiles = @("content.js", "content.css", "popup.html", "popup.js", "icons", "lib")
foreach ($f in $commonFiles) {
    Copy-Item -Recurse (Join-Path $SrcDir $f) "$BuildDir\"
}
Copy-Item (Join-Path $SrcDir "background-firefox.js") "$BuildDir\background-firefox.js"
Copy-Item (Join-Path $SrcDir "manifest-firefox.json") "$BuildDir\manifest.json"

npx web-ext sign `
    --source-dir "$BuildDir" `
    --artifacts-dir "$SignedDir" `
    --api-key "$env:AMO_JWT_ISSUER" `
    --api-secret "$env:AMO_JWT_SECRET" `
    --channel unlisted

Write-Host "Signed .xpi written to $SignedDir"
