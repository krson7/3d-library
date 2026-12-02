"""GUI startup helper. Let the official addon's auto-start timer run."""
import addon_utils
import bpy

if bpy.app.background:
    raise RuntimeError("Live MCP requires a GUI event loop, not background Blender")
if not addon_utils.check("blender_mcp")[1]:
    bpy.ops.preferences.addon_enable(module="blender_mcp")
print("Blender MCP enabled. Check N sidebar > MCP for Blender > Start MCP Server if needed.")
