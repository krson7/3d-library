[CmdletBinding()]
param([string]$BlenderPath)
$ErrorActionPreference = 'Stop'
$workspaceRoot = Split-Path -Parent $PSScriptRoot
foreach ($folder in 'scripts','scenes','assets','textures','renders','exports','references','logs','tools','downloads') {
    New-Item -ItemType Directory -Path (Join-Path $workspaceRoot $folder) -Force | Out-Null
}
Start-Transcript -Path (Join-Path $workspaceRoot ('logs/setup-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log'))
try {
    function Find-Program([string]$Name, [string[]]$Candidates) {
        $command = Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($command) { return $command.Source }
        foreach ($candidate in $Candidates) {
            if ($candidate -and (Test-Path -LiteralPath $candidate)) { return (Resolve-Path -LiteralPath $candidate).Path }
        }
        return $null
    }
    function Find-Blender {
        if ($BlenderPath) { return (Resolve-Path -LiteralPath $BlenderPath).Path }
        $candidates = @(Get-ChildItem -Path "$env:ProgramFiles/Blender Foundation/Blender */blender.exe" -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | ForEach-Object FullName)
        return Find-Program 'blender.exe' $candidates
    }
    function Add-UserPath([string]$Directory) {
        $existing = [Environment]::GetEnvironmentVariable('Path', 'User')
        if (($existing -split ';').TrimEnd('\') -notcontains $Directory.TrimEnd('\')) {
            $updated = if ($existing) { $existing.TrimEnd(';') + ';' + $Directory } else { $Directory }
            [Environment]::SetEnvironmentVariable('Path', $updated, 'User')
        }
        $env:Path = $Directory + ';' + $env:Path
    }
    # Preserve all Codex settings before installing or registering anything.
    $codexConfig = Join-Path $env:USERPROFILE '.codex/config.toml'
    if (Test-Path -LiteralPath $codexConfig) {
        Copy-Item -LiteralPath $codexConfig -Destination (Join-Path $workspaceRoot ('logs/config-before-setup-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.toml.bak'))
        # Stop before installing another Blender server if one is already configured.
        if (Select-String -LiteralPath $codexConfig -Pattern '(?i)mcp-for-blender|blender-mcp|\[mcp_servers\.blender\]' -Quiet) {
            throw 'Existing Blender MCP configuration found. Preserved without changes; inspect it before rerunning setup.'
        }
    }
    if (Get-Process -Name blender -ErrorAction SilentlyContinue) {
        throw 'Save your Blender work, close Blender, and rerun. This script starts a dedicated test session.'
    }
    $wingetExe = Find-Program 'winget.exe' @()
    $blenderExe = Find-Blender
    if (-not $blenderExe) {
        if (-not $wingetExe) { throw 'winget unavailable. Install stable Blender from https://www.blender.org/download/ and rerun with -BlenderPath.' }
        & $wingetExe install --id BlenderFoundation.Blender -e --source winget --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -ne 0) { throw "Blender winget install failed ($LASTEXITCODE). Use https://www.blender.org/download/ and rerun." }
        $blenderExe = Find-Blender
        if (-not $blenderExe) { throw 'Blender executable not found. Rerun with -BlenderPath pointing to blender.exe.' }
    }
    $uvCandidates = @((Join-Path $workspaceRoot 'tools/uv/uv.exe'), "$env:USERPROFILE/.local/bin/uv.exe", "$env:LOCALAPPDATA/Microsoft/WinGet/Links/uv.exe")
    $uvExe = Find-Program 'uv.exe' $uvCandidates
    if (-not $uvExe -and $wingetExe) {
        & $wingetExe install --id astral-sh.uv -e --source winget --accept-package-agreements --accept-source-agreements
        $uvExe = Find-Program 'uv.exe' $uvCandidates
        if (-not $uvExe) {
            $foundUv = @(Get-ChildItem -Path "$env:LOCALAPPDATA/Microsoft/WinGet/Packages/astral-sh.uv_*/uv.exe" -ErrorAction SilentlyContinue)
            if ($foundUv.Count -gt 0) { $uvExe = $foundUv[0].FullName }
        }
    }
    if (-not $uvExe) {
        # Official standalone installer fallback; installs only under this workspace.
        $installer = Join-Path $workspaceRoot 'downloads/uv-install.ps1'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://astral.sh/uv/install.ps1' -OutFile $installer
        $env:UV_INSTALL_DIR = Join-Path $workspaceRoot 'tools/uv'
        $env:UV_NO_MODIFY_PATH = '1'
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer
        if ($LASTEXITCODE -ne 0) { throw 'Official uv installer failed' }
        $uvExe = Find-Program 'uv.exe' $uvCandidates
    }
    if (-not $uvExe) { throw 'uv not found after installation' }
    $uvxExe = Join-Path (Split-Path -Parent $uvExe) 'uvx.exe'
    if (-not (Test-Path -LiteralPath $uvxExe)) { throw 'uvx.exe missing next to uv.exe' }
    Add-UserPath (Split-Path -Parent $blenderExe)
    Add-UserPath (Split-Path -Parent $uvExe)
    $env:UV_CACHE_DIR = Join-Path $workspaceRoot 'tools/uv-cache'
    $env:UV_PYTHON_INSTALL_DIR = Join-Path $workspaceRoot 'tools/python'
    $env:UV_TOOL_DIR = Join-Path $workspaceRoot 'tools/uv-tools'
    $env:UV_TOOL_BIN_DIR = Join-Path $workspaceRoot 'tools/bin'
    $env:DISABLE_TELEMETRY = 'true'
    & $uvExe python install 3.12
    if ($LASTEXITCODE -ne 0) { throw 'Isolated Python installation failed' }
    $managedPython = (& $uvExe python find --managed-python 3.12 | Select-Object -Last 1).Trim()
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $managedPython)) { throw 'Managed Python unavailable' }
    $release = Invoke-RestMethod -Uri 'https://pypi.org/pypi/mcp-for-blender/json'
    $packageVersion = $release.info.version
    & $uvExe tool install --python $managedPython "mcp-for-blender==$packageVersion"
    if ($LASTEXITCODE -ne 0) { throw 'MCP server installation failed' }
    $blenderVersion = (& $blenderExe --version | Select-Object -First 1)
    if ($blenderVersion -notmatch 'Blender (\d+)\.(\d+)') { throw 'Could not determine Blender version' }
    $versionFolder = $Matches[1] + '.' + $Matches[2]
    $blenderUserRoot = Join-Path $env:APPDATA ('Blender Foundation/Blender/' + $versionFolder)
    $addonsDir = Join-Path $blenderUserRoot 'scripts/addons'
    $userPrefs = Join-Path $blenderUserRoot 'config/userpref.blend'
    if (Test-Path -LiteralPath $userPrefs) {
        Copy-Item -LiteralPath $userPrefs -Destination (Join-Path $workspaceRoot ('logs/userpref-before-blender-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.blend'))
    }
    $serverArgs = @('--python', $managedPython, '--from', "mcp-for-blender==$packageVersion", 'mcp-for-blender')
    & $uvxExe @serverArgs install-addon --addons-dir $addonsDir
    if ($LASTEXITCODE -ne 0) { throw 'Official Blender addon installation failed' }
    & $blenderExe --background --python-exit-code 1 --python (Join-Path $PSScriptRoot 'enable_addon.py') -- $workspaceRoot
    if ($LASTEXITCODE -ne 0) { throw 'Blender bpy/addon activation failed; see transcript' }
    $runtime = [ordered]@{blender=$blenderExe; blender_version=$blenderVersion; uv=$uvExe; uvx=$uvxExe; python=$managedPython; package_version=$packageVersion; server_args=$serverArgs; addons_dir=$addonsDir; configured_at=(Get-Date -Format o)}
    $runtime | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $workspaceRoot 'logs/runtime.json') -Encoding UTF8
    & $managedPython (Join-Path $PSScriptRoot 'configure_codex.py') --config $codexConfig --uvx $uvxExe --python $managedPython --version $packageVersion --root $workspaceRoot
    if ($LASTEXITCODE -ne 0) { throw 'Codex registration failed; existing entries were preserved' }
    # Blender is the interactive application the user needs to inspect.
    $launchScript = Join-Path $PSScriptRoot 'launch_session.py'
    Start-Process -FilePath $blenderExe -WorkingDirectory $workspaceRoot -ArgumentList @('--python', ('"' + $launchScript + '"')) -WindowStyle Normal
    Write-Host 'Blender is opening. Dismiss its first-run/splash dialog if shown.'
    Write-Host 'If the sidebar server is stopped: 3D viewport > N > MCP for Blender > Start MCP Server.'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'verify.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Live MCP verification incomplete. Keep Blender open and rerun scripts/verify.ps1.' }
    Write-Host 'Protocol tests finished. Restart Codex and inspect /mcp. Codex must still visually inspect the captured PNG.'
} finally {
    Stop-Transcript
}
