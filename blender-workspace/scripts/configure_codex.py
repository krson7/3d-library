"""Append one Blender server, preserving existing TOML bytes and other servers."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import re
import shutil
import tomllib


def configure(config: Path, uvx: str, python: str, version: str, root: Path):
    original = config.read_bytes() if config.exists() else b""
    document = tomllib.loads(original.decode("utf-8-sig"))
    for name, server in document.get("mcp_servers", {}).items():
        launch = " ".join([server.get("command", ""), *server.get("args", [])]).lower()
        if name == "blender" or "mcp-for-blender" in launch or "blender-mcp" in launch:
            raise RuntimeError(f"Existing Blender MCP entry '{name}': preserved; reconcile manually to avoid duplication.")
    if not re.fullmatch(r"\d+(?:\.\d+)+(?:[a-zA-Z0-9.+-]*)", version):
        raise ValueError("Invalid package version")
    env = {
        "DISABLE_TELEMETRY": "true", "BLENDER_HOST": "127.0.0.1", "BLENDER_PORT": "9876",
        "UV_CACHE_DIR": str(root / "tools/uv-cache"),
        "UV_PYTHON_INSTALL_DIR": str(root / "tools/python"),
        "UV_TOOL_DIR": str(root / "tools/uv-tools"),
    }
    q = lambda v: json.dumps(v, ensure_ascii=False)
    args = ["--python", python, "--from", f"mcp-for-blender=={version}", "mcp-for-blender"]
    snippet = "\n\n[mcp_servers.blender]\n"
    snippet += f"command = {q(uvx)}\nargs = {q(args)}\n"
    snippet += f"cwd = {q(str(root))}\nstartup_timeout_sec = 120\ntool_timeout_sec = 240\n"
    snippet += "\n[mcp_servers.blender.env]\n"
    snippet += "".join(f"{k} = {q(v)}\n" for k, v in env.items())
    candidate = original + snippet.encode("utf-8")
    parsed = tomllib.loads(candidate.decode("utf-8-sig"))
    remaining = dict(parsed)
    remaining["mcp_servers"] = {k: v for k, v in parsed["mcp_servers"].items() if k != "blender"}
    expected = dict(document)
    expected.setdefault("mcp_servers", {})
    if remaining != expected:
        raise RuntimeError("Refusing to change unrelated configuration")
    backup = None
    if config.exists():
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        backup = config.with_name(f"config.toml.before-blender-{stamp}.bak")
        shutil.copy2(config, backup)
        shutil.copy2(config, root / "logs" / backup.name)
    config.parent.mkdir(parents=True, exist_ok=True)
    temporary = config.with_name(f"config.toml.blender-{os.getpid()}.tmp")
    try:
        with temporary.open("xb") as output:
            output.write(candidate)
        # Do not overwrite edits made by another client while preparing the change.
        if (config.read_bytes() if config.exists() else b"") != original:
            raise RuntimeError("Configuration changed concurrently; rerun after other edits finish")
        os.replace(temporary, config)
    finally:
        temporary.unlink(missing_ok=True)
    return {"config": str(config), "backup": str(backup) if backup else None,
            "server": parsed["mcp_servers"]["blender"], "other_settings_preserved": True}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--uvx", required=True)
    parser.add_argument("--python", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--root", type=Path, required=True)
    args = parser.parse_args()
    result = configure(args.config, args.uvx, args.python, args.version, args.root)
    (args.root / "logs/codex-registration.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Blender server registered. Existing settings preserved. Restart Codex after testing.")
