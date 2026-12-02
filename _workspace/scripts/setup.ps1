<#
.SYNOPSIS
    VidGen 3D — Optional Windows Environment Check & Dependency Bootstrapper.

.DESCRIPTION
    Verifies required tools (Python 3.11+, Node.js 20+, npm, FFmpeg, Blender 4.2+/4.5 LTS),
    installs Python packages from _workspace/scripts/requirements.txt, installs Remotion Studio
    dependencies + Headless Chromium, and downloads the CC0 3D asset library (6 Poly Haven 1K
    HDRIs, 6 PBR texture sets, and 51 Kenney CC0 3D models) into _workspace/assets/.

.EXAMPLE
    .\_workspace\scripts\setup.ps1 -CheckOnly
    .\_workspace\scripts\setup.ps1 --check-only
    .\_workspace\scripts\setup.ps1
#>

[CmdletBinding()]
param(
    [Alias('check-only')]
    [switch]$CheckOnly,

    [switch]$SkipPython,
    [switch]$SkipRemotion,
    [switch]$SkipAssets,

    [Alias('h')]
    [switch]$Help,

    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$RemainingArgs
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Accept POSIX-style double-dash flags (--CheckOnly, --check-only, --help, etc.)
if ($RemainingArgs) {
    foreach ($arg in $RemainingArgs) {
        switch -Regex ($arg) {
            '^--?check[-_]?only$' { $CheckOnly = $true }
            '^--?skip[-_]?python$' { $SkipPython = $true }
            '^--?skip[-_]?remotion$' { $SkipRemotion = $true }
            '^--?skip[-_]?assets$' { $SkipAssets = $true }
            '^--?h(elp)?$' { $Help = $true }
            default {
                Write-Host "[ERROR] Unknown argument: $arg" -ForegroundColor Red
                Write-Host "Run '.\_workspace\scripts\setup.ps1 -Help' for usage."
                exit 2
            }
        }
    }
}

if ($Help) {
    Write-Host @"
VidGen 3D Windows Setup Bootstrapper

Usage:
  .\_workspace\scripts\setup.ps1 [options]

Options:
  -CheckOnly, --CheckOnly, --check-only   Verify environment prerequisites without installing anything
  -SkipPython, --skip-python              Skip installing Python packages (requirements.txt)
  -SkipRemotion, --skip-remotion          Skip installing Remotion Studio packages & Chromium
  -SkipAssets, --skip-assets              Skip downloading CC0 HDRIs, PBR textures & 3D models
  -Help, --help                           Show this help message
"@
    exit 0
}

# --- Resolve repository paths dynamically (zero hardcoded paths) --------------
$ScriptsDir       = $PSScriptRoot
$RepoRoot         = (Resolve-Path (Join-Path $ScriptsDir '..\..')).Path
$RequirementsFile = Join-Path $ScriptsDir 'requirements.txt'
$RemotionDir      = Join-Path $ScriptsDir 'remotion-studio'
$AssetFetcher     = Join-Path $ScriptsDir 'fetch_cc0_assets.py'
$PortableBlender  = Join-Path $RepoRoot '_workspace\downloads\blender\blender.exe'
$CatalogPath      = Join-Path $RepoRoot '_workspace\assets\CATALOG.json'
$BlenderUrl       = 'https://www.blender.org/download/lts/4-5/'

function Write-Section {
    param([string]$Title)
    Write-Host ""
    Write-Host "=== $Title ===" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host "  [OK]      $Message" -ForegroundColor Green
}

function Write-WarnMsg {
    param([string]$Message)
    Write-Host "  [WARN]    $Message" -ForegroundColor Yellow
}

function Write-Fail {
    param([string]$Message)
    Write-Host "  [MISSING] $Message" -ForegroundColor Red
}

function Invoke-Probe {
    param(
        [string]$FilePath,
        [string[]]$Arguments
    )
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $FilePath @Arguments 2>&1
        $code = $LASTEXITCODE
        return [PSCustomObject]@{
            ExitCode = $code
            Output   = ($output | Out-String).Trim()
        }
    } catch {
        return [PSCustomObject]@{
            ExitCode = 1
            Output   = $_.Exception.Message
        }
    } finally {
        $ErrorActionPreference = $prevPref
    }
}

Write-Host "VidGen 3D Setup (Windows)" -ForegroundColor Cyan
Write-Host "Repository root: $RepoRoot"
if ($CheckOnly) {
    Write-Host "Mode: --check-only (read-only verification, no changes will be made)" -ForegroundColor Yellow
}

# ==============================================================================
# 1. Prerequisite Checks
# ==============================================================================
Write-Section "Checking Prerequisites"

$MissingPrereqs = New-Object System.Collections.Generic.List[string]

# --- Python 3.11+ ---
$PythonCmd = $null
$PythonPrefixArgs = @()
$PythonOk = $false

$pythonCandidates = @(
    @{ Exe = 'python';  Prefix = @() },
    @{ Exe = 'py';      Prefix = @('-3') },
    @{ Exe = 'python3'; Prefix = @() }
)

foreach ($cand in $pythonCandidates) {
    $cmdInfo = Get-Command $cand.Exe -ErrorAction SilentlyContinue
    if (-not $cmdInfo) { continue }
    $probeArgs = @($cand.Prefix) + @('-c', "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')")
    $res = Invoke-Probe -FilePath $cmdInfo.Source -Arguments $probeArgs
    if ($res.ExitCode -eq 0 -and $res.Output -match '^(\d+)\.(\d+)\.(\d+)$') {
        $maj = [int]$Matches[1]
        $min = [int]$Matches[2]
        $PythonCmd = $cmdInfo.Source
        $PythonPrefixArgs = @($cand.Prefix)
        if ($maj -gt 3 -or ($maj -eq 3 -and $min -ge 11)) {
            $PythonOk = $true
            Write-Ok "Python $($res.Output) ($PythonCmd)"
        } else {
            Write-Fail "Python $($res.Output) found at $PythonCmd, but Python 3.11+ is required."
            $MissingPrereqs.Add('Python 3.11+')
        }
        break
    }
}
if (-not $PythonCmd) {
    Write-Fail "Python 3.11+ not found on PATH. Install from https://www.python.org/downloads/"
    $MissingPrereqs.Add('Python 3.11+')
}

# --- Node.js 20+ ---
$NodeOk = $false
$nodeCmd = Get-Command 'node' -ErrorAction SilentlyContinue
if ($nodeCmd) {
    $res = Invoke-Probe -FilePath $nodeCmd.Source -Arguments @('--version')
    if ($res.ExitCode -eq 0 -and $res.Output -match '^v(\d+)\.(\d+)\.(\d+)') {
        $nodeMaj = [int]$Matches[1]
        if ($nodeMaj -ge 20) {
            $NodeOk = $true
            Write-Ok "Node.js $($res.Output) ($($nodeCmd.Source))"
        } else {
            Write-Fail "Node.js $($res.Output) found, but Node.js 20+ is required."
            $MissingPrereqs.Add('Node.js 20+')
        }
    } else {
        Write-Fail "Could not determine Node.js version from $($nodeCmd.Source)."
        $MissingPrereqs.Add('Node.js 20+')
    }
} else {
    Write-Fail "Node.js 20+ not found on PATH. Install from https://nodejs.org/"
    $MissingPrereqs.Add('Node.js 20+')
}

# --- npm / npx (prefer .cmd wrappers on Windows to avoid ExecutionPolicy blocks) ---
$NpmExe = $null
$NpxExe = $null
$npmCmdInfo = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
if (-not $npmCmdInfo) { $npmCmdInfo = Get-Command 'npm' -ErrorAction SilentlyContinue }
$npxCmdInfo = Get-Command 'npx.cmd' -ErrorAction SilentlyContinue
if (-not $npxCmdInfo) { $npxCmdInfo = Get-Command 'npx' -ErrorAction SilentlyContinue }

if ($npmCmdInfo) {
    $res = Invoke-Probe -FilePath $npmCmdInfo.Source -Arguments @('--version')
    if ($res.ExitCode -eq 0 -and $res.Output) {
        $NpmExe = $npmCmdInfo.Source
        if ($npxCmdInfo) { $NpxExe = $npxCmdInfo.Source }
        Write-Ok "npm $($res.Output) ($NpmExe)"
    } else {
        Write-Fail "npm found at $($npmCmdInfo.Source) but failed to report version."
        $MissingPrereqs.Add('npm')
    }
} else {
    Write-Fail "npm not found on PATH (bundled with Node.js 20+)."
    $MissingPrereqs.Add('npm')
}

# --- FFmpeg & FFprobe ---
$ffmpegCmd = Get-Command 'ffmpeg' -ErrorAction SilentlyContinue
if ($ffmpegCmd) {
    $res = Invoke-Probe -FilePath $ffmpegCmd.Source -Arguments @('-version')
    $firstLine = ($res.Output -split "`r?`n")[0]
    if ($res.ExitCode -eq 0) {
        Write-Ok "FFmpeg ($firstLine)"
    } else {
        Write-Fail "FFmpeg found at $($ffmpegCmd.Source) but failed to execute."
        $MissingPrereqs.Add('FFmpeg')
    }
} else {
    Write-Fail "FFmpeg not found on PATH. Install via 'winget install Gyan.FFmpeg' or https://ffmpeg.org/download.html"
    $MissingPrereqs.Add('FFmpeg')
}

$ffprobeCmd = Get-Command 'ffprobe' -ErrorAction SilentlyContinue
if ($ffprobeCmd) {
    Write-Ok "FFprobe ($($ffprobeCmd.Source))"
} else {
    Write-WarnMsg "FFprobe not found on PATH (usually bundled with FFmpeg; required by qa_audit.py and xray_scan.py)."
}

# --- Blender 4.2+ / 4.5 LTS ---
$BlenderExe = $null
if (Test-Path $PortableBlender) {
    $BlenderExe = $PortableBlender
} else {
    $blenderOnPath = Get-Command 'blender' -ErrorAction SilentlyContinue
    if ($blenderOnPath) {
        $BlenderExe = $blenderOnPath.Source
    } elseif (Test-Path 'C:\Program Files\Blender Foundation') {
        $installedBlenders = Get-ChildItem -Path 'C:\Program Files\Blender Foundation' -Filter 'blender.exe' -Recurse -Depth 2 -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending
        if ($installedBlenders) {
            $BlenderExe = $installedBlenders[0].FullName
        }
    }
}

if ($BlenderExe) {
    $res = Invoke-Probe -FilePath $BlenderExe -Arguments @('--version')
    $firstLine = ($res.Output -split "`r?`n")[0]
    if ($res.ExitCode -eq 0 -and $firstLine -match 'Blender\s+(\d+)\.(\d+)') {
        $bMaj = [int]$Matches[1]
        $bMin = [int]$Matches[2]
        if ($bMaj -gt 4 -or ($bMaj -eq 4 -and $bMin -ge 2)) {
            Write-Ok "$firstLine ($BlenderExe)"
        } else {
            Write-Fail "$firstLine found at $BlenderExe, but Blender 4.2+ / 4.5 LTS is required."
            $MissingPrereqs.Add('Blender 4.5 LTS')
        }
    } else {
        Write-Fail "Blender found at $BlenderExe but failed version check."
        $MissingPrereqs.Add('Blender 4.5 LTS')
    }
} else {
    Write-Fail "Blender 4.2+ / 4.5 LTS not found at _workspace\downloads\blender\blender.exe or on PATH."
    Write-Host "            Download official Blender 4.5 LTS portable (.zip): $BlenderUrl" -ForegroundColor Yellow
    Write-Host "            Extract the archive so blender.exe is at: _workspace\downloads\blender\blender.exe" -ForegroundColor Yellow
    Write-Host "            (Or install Blender system-wide so 'blender' is on PATH.)" -ForegroundColor Yellow
    $MissingPrereqs.Add('Blender 4.5 LTS')
}

# ==============================================================================
# 2. Check-Only Workspace State Report
# ==============================================================================
if ($CheckOnly) {
    Write-Section "Checking Workspace Dependencies (Read-Only)"

    if ($PythonOk) {
        $pyCheckArgs = @($PythonPrefixArgs) + @('-c', "import numpy, scipy, PIL; print(f'numpy {numpy.__version__}, scipy {scipy.__version__}, pillow {PIL.__version__}')")
        $pyRes = Invoke-Probe -FilePath $PythonCmd -Arguments $pyCheckArgs
        if ($pyRes.ExitCode -eq 0) {
            Write-Ok "Python packages installed: $($pyRes.Output)"
        } else {
            Write-WarnMsg "Python packages pending (run setup without -CheckOnly, or: pip install -r _workspace\scripts\requirements.txt)"
        }
    }

    $remotionNodeModules = Join-Path $RemotionDir 'node_modules'
    if (Test-Path $remotionNodeModules) {
        Write-Ok "Remotion Studio node_modules present ($remotionNodeModules)"
    } else {
        Write-WarnMsg "Remotion Studio node_modules not installed yet (_workspace\scripts\remotion-studio\node_modules)"
    }

    if (Test-Path $CatalogPath) {
        Write-Ok "CC0 Asset Library populated ($CatalogPath)"
    } else {
        Write-WarnMsg "CC0 Asset Library not fetched yet (run: python _workspace\scripts\fetch_cc0_assets.py)"
    }

    $xrayScanScript = Join-Path $RepoRoot '.agents\skills\xray\scripts\xray_scan.py'
    if (Test-Path $xrayScanScript) {
        Write-Ok "X-Ray Style Reverse-Engineering skill present (.agents\skills\xray\)"
    } else {
        Write-WarnMsg "X-Ray skill scripts not found under .agents\skills\xray\scripts\"
    }

    Write-Section "Check-Only Summary"
    if ($MissingPrereqs.Count -eq 0) {
        Write-Ok "All core prerequisites are ready!"
        exit 0
    } else {
        Write-Fail "Missing prerequisites: $($MissingPrereqs -join ', ')"
        exit 1
    }
}

# ==============================================================================
# 3. Install Python Dependencies
# ==============================================================================
if (-not $SkipPython) {
    Write-Section "Installing Python Dependencies"
    if (-not $PythonOk) {
        Write-Fail "Cannot install Python dependencies without Python 3.11+."
        exit 1
    }
    if (-not (Test-Path $RequirementsFile)) {
        Write-Fail "Requirements file not found: $RequirementsFile"
        exit 1
    }
    $pipArgs = @($PythonPrefixArgs) + @('-m', 'pip', 'install', '-r', $RequirementsFile)
    Write-Host "  Running: $PythonCmd $($pipArgs -join ' ')"
    & $PythonCmd @pipArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "pip install failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }
    Write-Ok "Python packages installed from requirements.txt"
} else {
    Write-WarnMsg "Skipping Python dependencies (-SkipPython)"
}

# ==============================================================================
# 4. Install Remotion Studio Dependencies & Headless Chromium
# ==============================================================================
if (-not $SkipRemotion) {
    Write-Section "Installing Remotion Studio Dependencies"
    if (-not $NodeOk -or -not $NpmExe) {
        Write-Fail "Cannot install Remotion Studio without Node.js 20+ and npm."
        exit 1
    }
    if (-not (Test-Path (Join-Path $RemotionDir 'package.json'))) {
        Write-Fail "Remotion Studio package.json not found in $RemotionDir"
        exit 1
    }
    Push-Location $RemotionDir
    try {
        if (Test-Path (Join-Path $RemotionDir 'package-lock.json')) {
            Write-Host "  Running: npm ci (in _workspace\scripts\remotion-studio)"
            & $NpmExe ci
        } else {
            Write-Host "  Running: npm install (in _workspace\scripts\remotion-studio)"
            & $NpmExe install
        }
        if ($LASTEXITCODE -ne 0) {
            Write-Fail "npm install failed with exit code $LASTEXITCODE."
            exit $LASTEXITCODE
        }

        if (-not $NpxExe) {
            Write-Fail "npx not found on PATH; cannot run 'npx remotion browser ensure'."
            exit 1
        }
        Write-Host "  Running: npx remotion browser ensure"
        & $NpxExe remotion browser ensure
        if ($LASTEXITCODE -ne 0) {
            Write-Fail "npx remotion browser ensure failed with exit code $LASTEXITCODE."
            exit $LASTEXITCODE
        }
        Write-Ok "Remotion Studio packages and Headless Chromium ready"
    } finally {
        Pop-Location
    }
} else {
    Write-WarnMsg "Skipping Remotion Studio setup (-SkipRemotion)"
}

# ==============================================================================
# 5. Populate CC0 3D Asset Library
# ==============================================================================
if (-not $SkipAssets) {
    Write-Section "Populating CC0 3D Asset Library (6 HDRIs, 6 PBR Sets, 51 3D Models)"
    if (-not $PythonOk) {
        Write-Fail "Cannot run fetch_cc0_assets.py without Python 3.11+."
        exit 1
    }
    if (-not (Test-Path $AssetFetcher)) {
        Write-Fail "Asset fetcher not found: $AssetFetcher"
        exit 1
    }
    $fetchArgs = @($PythonPrefixArgs) + @($AssetFetcher)
    Write-Host "  Running: $PythonCmd $($fetchArgs -join ' ')"
    & $PythonCmd @fetchArgs
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "fetch_cc0_assets.py failed with exit code $LASTEXITCODE."
        exit $LASTEXITCODE
    }
    Write-Ok "CC0 Asset Library populated in _workspace\assets\"
} else {
    Write-WarnMsg "Skipping CC0 asset download (-SkipAssets)"
}

# ==============================================================================
# 6. Final Summary
# ==============================================================================
Write-Section "Bootstrap Complete"
if ($MissingPrereqs.Count -gt 0) {
    Write-WarnMsg "Automated steps finished, but these external prerequisites still need manual installation:"
    foreach ($item in $MissingPrereqs) {
        Write-Host "    - $item" -ForegroundColor Yellow
    }
    if ($MissingPrereqs -contains 'Blender 4.5 LTS') {
        Write-Host "  Blender 4.5 LTS download: $BlenderUrl" -ForegroundColor Yellow
        Write-Host "  Extract portable zip into: _workspace\downloads\blender\" -ForegroundColor Yellow
    }
    Write-Host "  Re-run '.\_workspace\scripts\setup.ps1 -CheckOnly' once installed."
    exit 1
}

Write-Ok "VidGen 3D environment is fully bootstrapped and ready!"
Write-Host "  Next step: review SETUP.md for smoke-test verification commands."
exit 0
