$ErrorActionPreference = 'Stop'
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$runtimeFile = Join-Path $workspaceRoot 'logs/runtime.json'
if (-not (Test-Path -LiteralPath $runtimeFile)) { throw 'Run setup.ps1 first; no runtime.json exists' }
$runtime = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
$env:UV_CACHE_DIR = Join-Path $workspaceRoot 'tools/uv-cache'
$env:UV_PYTHON_INSTALL_DIR = Join-Path $workspaceRoot 'tools/python'
$env:UV_TOOL_DIR = Join-Path $workspaceRoot 'tools/uv-tools'
$env:DISABLE_TELEMETRY = 'true'
$ready = $false
for ($attempt = 0; $attempt -lt 45; $attempt++) {
    $socket = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $socket.BeginConnect('127.0.0.1',9876,$null,$null)
        if ($pending.AsyncWaitHandle.WaitOne(500)) { $socket.EndConnect($pending); $ready = $true }
    } catch {} finally { $socket.Dispose() }
    if ($ready) { break }
    Start-Sleep -Seconds 1
}
if (-not $ready) { throw 'Blender port 9876 not reachable. Start the add-on server in Blender and rerun verify.ps1.' }
$serverPython = Join-Path $workspaceRoot 'tools/uv-tools/mcp-for-blender/Scripts/python.exe'
if (Test-Path -LiteralPath $serverPython) {
    # Reuse the server's installed SDK. Avoid building a second environment in OneDrive.
    & $serverPython (Join-Path $PSScriptRoot 'verify_mcp.py')
} else {
    & $runtime.uv run --no-project --python $runtime.python --with 'mcp>=1.26.0,<2' (Join-Path $PSScriptRoot 'verify_mcp.py')
}
exit $LASTEXITCODE
