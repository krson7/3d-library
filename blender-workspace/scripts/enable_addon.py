"""Run with Blender --background --python; not a live MCP connection test."""
import addon_utils
import bpy
import json
from pathlib import Path
import sys

root = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
bpy.ops.preferences.addon_enable(module="blender_mcp")
enabled = addon_utils.check("blender_mcp")[1]
if not enabled:
    raise RuntimeError("Blender MCP addon failed to enable")
bpy.ops.wm.save_userpref()
import blender_mcp
result = {"blender": bpy.app.version_string, "python": sys.version,
          "bpy_api": "passed", "addon_enabled": enabled,
          "addon_path": blender_mcp.__file__,
          "addon_version": list(getattr(blender_mcp, "ADDON_VERSION", ())),
          "note": "Background API/activation test only; GUI MCP tests are separate."}
(root / "logs/blender-api.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
print(json.dumps(result))
