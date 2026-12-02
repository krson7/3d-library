"""Read-only Windows inventory; writes the report only inside blender-workspace."""
import ctypes
from ctypes import wintypes as wt
from datetime import datetime
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tomllib
import winreg

ROOT = Path(__file__).resolve().parents[1]


def registry(hive, key, names):
    try:
        with winreg.OpenKey(hive, key) as handle:
            return {name: winreg.QueryValueEx(handle, name)[0] for name in names}
    except OSError as exc:
        return {"error": str(exc)}


def command(arguments):
    try:
        result = subprocess.run(arguments, capture_output=True, text=True, errors="replace", timeout=20)
        return {"exit_code": result.returncode, "stdout": result.stdout.strip(), "stderr": result.stderr.strip()}
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"error": str(exc)}


class Memory(ctypes.Structure):
    _fields_ = [("length", wt.DWORD), ("load", wt.DWORD)] + [
        (name, ctypes.c_ulonglong) for name in
        ("total", "available", "page_total", "page_available", "virtual_total", "virtual_available", "extended")]


memory = Memory()
memory.length = ctypes.sizeof(memory)
memory_ok = ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(memory))
installed_kb = ctypes.c_ulonglong()
installed_ok = ctypes.windll.kernel32.GetPhysicallyInstalledSystemMemory(ctypes.byref(installed_kb))
config = Path("C:/Users/ekffu/.codex/config.toml")
config_data = tomllib.loads(config.read_text(encoding="utf-8-sig")) if config.exists() else {}
core = registry(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0", ["ProcessorNameString"])
versions = registry(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                    ["ProductName", "DisplayVersion", "CurrentBuild", "UBR", "EditionID"])
paths = {name: shutil.which(name) for name in ("python", "blender", "uv", "uvx", "winget", "nvidia-smi")}
default_blender = Path("C:/Program Files/Blender Foundation")
blender_candidates = list(default_blender.glob("Blender */blender.exe")) if default_blender.exists() else []
web_files = [ROOT.parent / name for name in ("package.json", "package-lock.json", "next.config.ts")]
report = {
    "recorded_at": datetime.now().astimezone().isoformat(),
    "windows_registry": versions,
    "windows_identity": "Windows 11 Home 25H2" if versions.get("CurrentBuild") == "26200" else "See registry fields",
    "identity_note": "ProductName reports legacy Windows 10 Home; build 26200 maps to Windows 11 25H2 in Microsoft release documentation.",
    "cpu": core,
    "ram_installed_gib": installed_kb.value / 1024**2 if installed_ok else None,
    "ram_usable_gib": round(memory.total / 2**30, 2) if memory_ok else None,
    "gpu": command(["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"]),
    "python": {"path": sys.executable, "version": sys.version},
    "command_paths": paths,
    "blender_default_path_candidates": [str(p) for p in blender_candidates],
    "codex": {
        "cli": command(["C:/Users/ekffu/AppData/Roaming/npm/codex.cmd", "--version"]),
        "user_config": str(config),
        "user_config_sha256": hashlib.sha256(config.read_bytes()).hexdigest() if config.exists() else None,
        "mcp_servers": [{"name": k, "command": v.get("command"), "enabled": v.get("enabled", True)}
                        for k, v in config_data.get("mcp_servers", {}).items()],
        "project_config_exists": (ROOT.parent / ".codex/config.toml").exists(),
        "native_blender_tools_in_current_session": False,
    },
    "web_dependency_file_hashes": {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in web_files if p.exists()},
    "known_session_restrictions": [
        "WMI/CIM inventory denied (0x80041003)",
        "winget.exe execution failed: The file cannot be accessed by the system",
        "Official GitHub download via Invoke-WebRequest failed: unable to connect to remote server",
        "Managed session allows workspace writes only; privilege escalation approvals disabled",
    ],
    "cycles_gpu_status": "Hardware eligible for OptiX/CUDA; actual Blender enumeration/render not verified",
    "cycles_cpu_status": "Not configured or rendered: Blender unavailable",
}
(ROOT / "logs/environment.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(report, indent=2, ensure_ascii=True))
