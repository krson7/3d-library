"""Real stdio MCP tools/call tests, not direct TCP commands or mocked Blender.

Run through verify.ps1 after setup. Images still need actual Codex visual review.
"""
import asyncio
import base64
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
STAMP = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
RESULTS = ROOT / "logs" / f"mcp-verification-{STAMP}.json"
GOAL = "환경 구축과 기본 연결 테스트까지만 완료하고 결과를 보고해."
REPORT = {
    "started_at": datetime.now().astimezone().isoformat(),
    "transport": "MCP Python SDK stdio ClientSession, tools/list and tools/call",
    "codex_native_tools": "not_verified_requires_Codex_restart_and_native_tool_call",
    "visual_analysis": "not_verified_requires_Codex_to_open_actual_viewport_PNG",
    "checks": [],
}
MARKER = "BLENDER_ENV_RESULT:"


def persist():
    RESULTS.write_text(json.dumps(REPORT, indent=2, ensure_ascii=False), encoding="utf-8")


def record(name, status, **details):
    REPORT["checks"].append({"name": name, "status": status, **details})
    persist()
    print(f"{status.upper()}: {name}", flush=True)


def output(value):
    return "\nprint(" + repr(MARKER) + " + json.dumps(" + value + "))\n"


async def run():
    # Import inside the function so missing dependencies also produce an honest report.
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    runtime = json.loads((ROOT / "logs/runtime.json").read_text(encoding="utf-8-sig"))
    environment = dict(os.environ)
    environment.update(DISABLE_TELEMETRY="true", BLENDER_HOST="127.0.0.1", BLENDER_PORT="9876")
    parameters = StdioServerParameters(command=runtime["uvx"], args=runtime["server_args"],
                                       env=environment, cwd=str(ROOT))
    with (ROOT / "logs" / f"mcp-server-{STAMP}.log").open("w", encoding="utf-8") as stderr:
        async with stdio_client(parameters, errlog=stderr) as (read, write):
            async with ClientSession(read, write, read_timeout_seconds=timedelta(seconds=240)) as session:
                initialized = await session.initialize()
                record("mcp_initialize", "passed", server=initialized.serverInfo.model_dump())
                tools = {t.name: t for t in (await session.list_tools()).tools}
                REPORT["available_tools"] = sorted(tools)
                persist()

                async def call(name, arguments):
                    if name not in tools:
                        raise RuntimeError(f"Required MCP tool absent: {name}")
                    # Filter version-specific optional arguments using the actual tool schema.
                    props = tools[name].inputSchema.get("properties", {})
                    arguments = {k: v for k, v in arguments.items() if k in props}
                    result = await session.call_tool(name, arguments=arguments)
                    text = "\n".join(c.text for c in result.content if c.type == "text")
                    if result.isError or text.lstrip().lower().startswith(("error", "rejected", "could not")):
                        raise RuntimeError(f"{name}: {text[:3000]}")
                    return result, text

                async def code(name, source):
                    try:
                        _, text = await call("execute_blender_code", {"code": "import bpy, json\n" + source,
                                                                      "user_prompt": GOAL})
                        if MARKER not in text:
                            raise RuntimeError(f"No verified result marker: {text[:3000]}")
                        payload = json.loads(text.rsplit(MARKER, 1)[1].splitlines()[0])
                        record(name, "passed", result=payload)
                        return payload
                    except Exception as exc:
                        record(name, "failed", error=str(exc))
                        raise

                _, text = await call("get_addon_status", {"user_prompt": GOAL})
                if '"blender_version"' not in text or '"blender_version": null' in text:
                    raise RuntimeError(f"Addon handshake not confirmed: {text}")
                record("blender_connection_and_addon_status", "passed", response=text)
                _, info = await call("get_scene_info", {"user_prompt": GOAL})
                record("scene_information_initial", "passed", response=info)
                await code("python_bpy_execution", output("{'blender': bpy.app.version_string, 'python': list(__import__('sys').version_info[:3])}"))
                scene_name = "Environment_Test_" + STAMP
                # A new scene avoids deleting anything from an existing startup scene.
                await code("create_test_object", f"""
scene = bpy.data.scenes.new({scene_name!r})
bpy.context.window.scene = scene
scene.unit_settings.system = 'METRIC'
bpy.ops.mesh.primitive_cube_add(size=2)
cube = bpy.context.object
cube.name = 'MCP_Test_Cube'
cube['environment_test'] = True
assert cube.type == 'MESH' and len(cube.data.vertices) == 8
""" + output("{'scene': scene.name, 'object': cube.name, 'vertices': len(cube.data.vertices)}"))
                await code("modify_position_and_dimensions", """
cube = bpy.data.objects['MCP_Test_Cube']
cube.location = (1, 0, 1.5)
cube.dimensions = (2, 3, 3)
bpy.context.view_layer.update()
assert all(abs(a-b)<0.0001 for a,b in zip(cube.location,(1,0,1.5)))
assert all(abs(a-b)<0.0001 for a,b in zip(cube.dimensions,(2,3,3)))
""" + output("{'location': list(cube.location), 'dimensions': list(cube.dimensions)}"))
                await code("create_and_apply_material", """
cube = bpy.data.objects['MCP_Test_Cube']
material = bpy.data.materials.new('MCP_Test_Blue')
material.use_nodes = True
material.diffuse_color = (0.035, 0.24, 0.65, 1)
shader = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
shader.inputs['Base Color'].default_value = material.diffuse_color
shader.inputs['Roughness'].default_value = 0.35
cube.data.materials.append(material)
assert cube.data.materials[0] == material
""" + output("{'material': material.name, 'base_color': list(shader.inputs['Base Color'].default_value)}"))
                await code("create_camera", """
from mathutils import Vector
bpy.ops.object.camera_add(location=(8, -10, 7))
camera = bpy.context.object
camera.name = 'MCP_Test_Camera'
camera.rotation_euler = (Vector((1,0,1.5))-camera.location).to_track_quat('-Z','Y').to_euler()
bpy.context.scene.camera = camera
assert camera.type == 'CAMERA'
""" + output("{'camera': camera.name, 'location': list(camera.location)}"))
                await code("create_light_and_world", """
scene = bpy.context.scene
bpy.ops.object.light_add(type='AREA', location=(1,-4,7))
light = bpy.context.object
light.name = 'MCP_Test_Area_Light'
light.data.energy = 1000
light.data.shape = 'DISK'
light.data.size = 5
light.rotation_euler = (bpy.data.objects['MCP_Test_Cube'].location-light.location).to_track_quat('-Z','Y').to_euler()
scene.world = bpy.data.worlds.new('MCP_Test_World')
scene.world.use_nodes = True
background = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
background.inputs['Color'].default_value = (0.15,0.15,0.15,1)
background.inputs['Strength'].default_value = 0.4
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            area.spaces.active.region_3d.view_perspective = 'CAMERA'
assert light.type == 'LIGHT' and light.data.energy == 1000
""" + output("{'light': light.name, 'type': light.data.type, 'energy': light.data.energy}"))

                async def capture():
                    tool = "look" if "look" in tools else "get_viewport_screenshot"
                    result, _ = await call(tool, {"mode": "viewport", "shading": "material",
                                                "target": ["MCP_Test_Cube"], "max_size": 768,
                                                "user_prompt": GOAL})
                    paths = []
                    for i, content in enumerate(result.content):
                        if content.type != "image":
                            continue
                        data = base64.b64decode(content.data, validate=True)
                        if data[:8] != b"\x89PNG\r\n\x1a\n":
                            raise RuntimeError("Viewport response is not a PNG")
                        width, height = struct.unpack(">II", data[16:24])
                        if min(width, height) < 16:
                            raise RuntimeError("Viewport image is unexpectedly small")
                        destination = ROOT / "renders" / f"viewport-{STAMP}-{i}.png"
                        destination.write_bytes(data)
                        paths.append({"path": str(destination), "width": width, "height": height})
                    if not paths:
                        raise RuntimeError("MCP returned no actual image content")
                    record("viewport_capture", "passed", tool=tool, images=paths,
                           visual_analysis="not_verified; PNG decoding is not visual inspection")

                try:
                    await capture()
                except Exception as exc:
                    record("viewport_capture", "failed", error=str(exc))

                render_prelude = """
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.render.resolution_x = 64
scene.render.resolution_y = 64
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.cycles.samples = 1
scene.cycles.use_denoising = False
"""
                cpu_ok = False
                try:
                    cpu_path = ROOT / "renders" / f"cycles-cpu-{STAMP}.png"
                    await code("cycles_cpu_render", render_prelude + f"""
scene.cycles.device = 'CPU'
scene.render.filepath = {str(cpu_path)!r}
result = bpy.ops.render.render(write_still=True)
assert 'FINISHED' in result
""" + output("{'engine': scene.render.engine, 'device': scene.cycles.device, 'render': scene.render.filepath}"))
                    cpu_ok = cpu_path.is_file() and cpu_path.stat().st_size > 0
                    if not cpu_ok:
                        record("cycles_cpu_render_file", "failed", error="Render file missing")
                except Exception:
                    pass
                selected = None
                for backend in ("OPTIX", "CUDA"):
                    try:
                        gpu_path = ROOT / "renders" / f"cycles-{backend.lower()}-{STAMP}.png"
                        await code(f"cycles_gpu_{backend.lower()}", render_prelude + f"""
preferences = bpy.context.preferences.addons['cycles'].preferences
preferences.compute_device_type = {backend!r}
preferences.get_devices()
gpu_devices = [d for d in preferences.devices if d.type == {backend!r}]
assert gpu_devices, 'No usable GPU device enumerated'
for device in preferences.devices:
    device.use = device.type == {backend!r}
scene.cycles.device = 'GPU'
scene.render.filepath = {str(gpu_path)!r}
result = bpy.ops.render.render(write_still=True)
assert 'FINISHED' in result
""" + output("{'backend': preferences.compute_device_type, 'devices': [d.name for d in gpu_devices], 'device': scene.cycles.device, 'render': scene.render.filepath}"))
                        if not gpu_path.is_file() or gpu_path.stat().st_size == 0:
                            raise RuntimeError("GPU render file missing")
                        selected = backend
                        break
                    except Exception as exc:
                        # Unsupported backend is a measured failure, not a successful GPU setup.
                        record(f"gpu_backend_{backend.lower()}_unavailable", "failed", error=str(exc))
                if selected is None and not cpu_ok:
                    raise RuntimeError("Neither CPU nor GPU Cycles rendering was verified")
                scene_path = ROOT / "scenes" / f"mcp-environment-test-{STAMP}.blend"
                await code("save_test_scene_and_render_configuration", f"""
scene = bpy.context.scene
scene.cycles.device = {'GPU' if selected else 'CPU'!r}
scene.render.resolution_x = 640
scene.render.resolution_y = 480
scene.cycles.samples = 32
scene.cycles.use_denoising = True
bpy.ops.wm.save_userpref()
bpy.ops.wm.save_as_mainfile(filepath={str(scene_path)!r})
""" + output("{'scene': bpy.context.scene.name, 'saved_file': bpy.data.filepath, 'render_device': scene.cycles.device}"))
                _, info = await call("get_scene_info", {"user_prompt": GOAL})
                record("scene_information_final", "passed", response=info)
                REPORT["render_device"] = selected or "CPU"
                REPORT["cpu_render_verified"] = cpu_ok
                REPORT["gpu_render_verified"] = selected is not None
                # Optional backend failures are retained, but do not invalidate a working fallback.
                REPORT["protocol_smoke_status"] = "passed" if any(
                    c["name"] == "viewport_capture" and c["status"] == "passed" for c in REPORT["checks"]
                ) else "incomplete_viewport_capture_failed"


if __name__ == "__main__":
    persist()
    try:
        asyncio.run(run())
    except Exception as exc:
        REPORT["protocol_smoke_status"] = "failed"
        REPORT["fatal_error"] = repr(exc)
        print(f"Verification failed: {exc}", file=sys.stderr)
    finally:
        REPORT["finished_at"] = datetime.now().astimezone().isoformat()
        persist()
        print(f"Report: {RESULTS}")
    sys.exit(0 if REPORT.get("protocol_smoke_status") == "passed" else 1)
