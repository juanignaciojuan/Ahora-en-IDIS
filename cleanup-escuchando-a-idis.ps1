# cleanup-escuchando-a-idis.ps1
# Safe cleanup script for gcr.io/listen-to-idis/escuchando-a-idis
# Usage:
# 1) Dry-run (default): Open PowerShell and run:
#    Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
#    .\cleanup-escuchando-a-idis.ps1
# 2) To actually delete older images: set -Delete switch
#    .\cleanup-escuchando-a-idis.ps1 -Delete
#
# The script keeps the newest N images (default 3) and lists older digests.
# Requires `gcloud` on PATH and authenticated to the correct project.

param(
    [int]$Keep = 3,
    [switch]$Delete,
    [string]$Project = "listen-to-idis",
    [string]$ImageName = "escuchando-a-idis"
)

$image = "gcr.io/$Project/$ImageName"
Write-Host "Project: $Project"
Write-Host "Image:   $image"
Write-Host "Keep:    $Keep"
Write-Host "Delete mode: $($Delete.IsPresent)"

# Fetch tags as JSON
Write-Host "Fetching image tags..."
$raw = & gcloud container images list-tags $image --format=json --limit=1000 2>$null
if (-not $raw) {
    Write-Error "No output from gcloud. Ensure gcloud is authenticated and the image exists: $image"
    exit 1
}

try {
    $json = $raw | ConvertFrom-Json
} catch {
    Write-Error "Failed to parse JSON from gcloud. Raw output:`n$raw"
    exit 1
}

if ($json.Count -eq 0) {
    Write-Host "No tags/digests found for $image"
    exit 0
}

# Normalize entries: ensure timestamp and digest fields
$entries = $json | Where-Object { $_.digest } | ForEach-Object {
    [PSCustomObject]@{
        digest = $_.digest
        timestamp = if ($_.timestamp) { [datetime]$_.timestamp } else { [datetime]::MinValue }
        tags = if ($_.tags) { $_.tags -join "," } else { "<untagged>" }
        sizeBytes = if ($_.sizeBytes) { [int64]$_.sizeBytes } else { 0 }
    }
}

$sorted = $entries | Sort-Object -Property timestamp -Descending

$total = $sorted.Count
Write-Host "Total versions found: $total"

if ($total -le $Keep) {
    Write-Host "There are $total versions which is <= keep count ($Keep). Nothing to delete."
    exit 0
}

$toKeep = $sorted | Select-Object -First $Keep
$toDelete = $sorted | Select-Object -Skip $Keep

Write-Host "\n=== Keeping (newest $Keep) ==="
foreach ($k in $toKeep) {
    Write-Host ("{0}  {1}  {2}  {3:N0} bytes" -f $k.digest, $k.timestamp, $k.tags, $k.sizeBytes)
}

Write-Host "\n=== Candidates for deletion (oldest first) ==="
foreach ($d in $toDelete) {
    Write-Host ("DRYRUN: gcloud container images delete {0}@{1} --quiet  # {2} bytes, tags: {3}" -f $image, $d.digest, $d.sizeBytes, $d.tags)
}

if ($Delete) {
    Write-Host "\nProceeding to delete $($toDelete.Count) items..."
    foreach ($d in $toDelete) {
        $full = "$image@$($d.digest)"
        Write-Host "Deleting $full"
        & gcloud container images delete $full --quiet
    }
    Write-Host "Deletion finished."
} else {
    Write-Host "\nDry-run complete. To perform deletions, re-run with -Delete switch."
}
