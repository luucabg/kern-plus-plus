# Optional development shortcut for Windows x64. No installer is run and no binary is redistributed.
# Provide the four signed binaries and the receiver manifest from the signed desktop archive documented in KERN.md.
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$SourceDirectory)
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or
    [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() -ne 'X64') {
    throw 'This set of capture helpers requires Windows x64.'
}
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..')).Path
$source = (Resolve-Path -LiteralPath $SourceDirectory).Path
$publisher = 'Hangzhou DeepSeek Artificial Intelligence Co., Ltd.'
$files = [ordered]@{
    'dsh-app-cast-helper.exe' = 'ACE6CE0CF98842AB68237E72FC79CB97C376C201A9D6F3F9E5D0365213F6C67D'
    # The upstream receiver loads its version and handshake capabilities from
    # the original pre-signing build record. Pin the signed binary separately.
    'frame-forwarding.json' = '29C27EAF2E4070840FBA86100F06114CAA02070084BD3AF8874C120523C58D8D'
    'frame-forwarding.node' = '38A2F41DCFA1820CF523A33B71AC8C34D32671A79FE26CA08C93D42ED8385A94'
    'shared-texture-hop.node' = '6178C6AF05124F4313AA6F018AE12567EDE0F5ACDF95F7D5BFEDCB977E26E400'
    'shared-texture-ingress.node' = 'AE9E9B8CEAE1555FA90FB33236230111FA51E091B636A8846D2D59223EEFFAD7'
}
$moduleDir = Join-Path $root 'apps\desktop\lib\native\win32-x64'
$captureDir = Join-Path $root 'packages\computer-use\app-cast\native\bin\win32-x64'
$jobs = foreach ($name in $files.Keys) {
    $from = Join-Path $source $name
    $dir = if ($name.EndsWith('.exe')) { $captureDir } else { $moduleDir }
    $dest = Join-Path $dir $name
    if ((Get-FileHash -LiteralPath $from -Algorithm SHA256).Hash -ne $files[$name]) {
        throw "Unexpected digest for $name"
    }
    if ($name -ne 'frame-forwarding.json') {
        $signature = Get-AuthenticodeSignature -LiteralPath $from
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo('SimpleName', $false) -ne $publisher) {
            throw "Unexpected signature for $name"
        }
    }
    if ((Test-Path -LiteralPath $dest) -and (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash -ne $files[$name]) {
        throw "Refusing to overwrite an existing build of $name"
    }
    [pscustomobject]@{ Source = $from; Destination = $dest; Hash = $files[$name] }
}
New-Item -ItemType Directory -Force -Path $moduleDir, $captureDir | Out-Null
foreach ($job in $jobs) {
    if (!(Test-Path -LiteralPath $job.Destination)) {
        [System.IO.File]::Copy($job.Source, $job.Destination, $false)
    }
    if ((Get-FileHash -LiteralPath $job.Destination -Algorithm SHA256).Hash -ne $job.Hash) {
        throw 'Capture helper verification failed after copy.'
    }
}
Copy-Item -LiteralPath (Join-Path $root 'packages\shared-texture\frame-forwarding\native\LICENSE') -Destination (Join-Path $moduleDir 'frame-forwarding.LICENSE')
Write-Output 'Verified the capture helper, receiver manifest and three texture modules for the Windows x64 desktop.'
