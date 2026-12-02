$ErrorActionPreference = 'Stop'
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$runtime = Get-Content -LiteralPath (Join-Path $workspaceRoot 'logs/runtime.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$osInfo = Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber
$processes = @(Get-Process -Name blender -ErrorAction SilentlyContinue | Select-Object Id,MainWindowTitle,Path)
$listener = @(Get-NetTCPConnection -LocalPort 9876 -State Listen -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess)
$uvVersion = & $runtime.uv --version
$uvxVersion = & $runtime.uvx --version
$wingetVersion = & winget.exe --version
$codexList = & 'C:/Users/ekffu/AppData/Roaming/npm/codex.cmd' mcp list --json
if ($LASTEXITCODE -ne 0) { throw 'Codex MCP listing failed' }
$codexList | Set-Content -LiteralPath (Join-Path $workspaceRoot 'logs/codex-mcp-list.json') -Encoding UTF8
$userPath = [Environment]::GetEnvironmentVariable('Path','User')
$metadata = & (Join-Path $workspaceRoot 'tools/uv-tools/mcp-for-blender/Scripts/python.exe') (Join-Path $PSScriptRoot 'installed_versions.py')
if ($LASTEXITCODE -ne 0) { throw 'Package version inspection failed' }
$result = [ordered]@{recorded_at=(Get-Date -Format o); windows=$osInfo; uv=$uvVersion; uvx=$uvxVersion; winget=$wingetVersion; blender_processes=$processes; listener=$listener; package_metadata=($metadata | ConvertFrom-Json); user_path_contains_blender=($userPath -split ';' -contains (Split-Path -Parent $runtime.blender)); user_path_contains_uv=($userPath -split ';' -contains (Split-Path -Parent $runtime.uv)); runtime=$runtime}
$result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $workspaceRoot 'logs/installed-environment.json') -Encoding UTF8
$result | ConvertTo-Json -Depth 8
