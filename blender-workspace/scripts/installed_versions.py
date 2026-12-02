import importlib.metadata
import json
import sys

print(json.dumps({"mcp_for_blender": importlib.metadata.version("mcp-for-blender"),
                  "mcp_sdk": importlib.metadata.version("mcp"),
                  "python": sys.version, "python_executable": sys.executable}))
