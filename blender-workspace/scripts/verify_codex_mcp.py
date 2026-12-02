"""Call Blender tools through the existing Codex app server, without starting an agent turn."""
import base64
from datetime import datetime
import json
import os
from pathlib import Path
import queue
import socket
import subprocess
import sys
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
STAMP = datetime.now().strftime('%Y%m%d-%H%M%S')
REPORT_PATH = ROOT / 'logs' / f'codex-native-mcp-{STAMP}.json'
REPORT = {'started_at': datetime.now().astimezone().isoformat(),
          'transport': 'existing Codex app-server proxy; mcpServer/tool/call',
          'new_agent_turn_started': False, 'checks': []}


def persist():
    REPORT_PATH.write_text(json.dumps(REPORT, indent=2, ensure_ascii=False), encoding='utf-8')


def main():
    import websocket
    thread_id = os.environ.get('CODEX_THREAD_ID')
    if not thread_id:
        raise RuntimeError('Current Codex thread ID is unavailable; no new thread will be created')
    codex = 'C:/Users/ekffu/AppData/Roaming/npm/codex.cmd'
    stderr = (ROOT / 'logs' / f'codex-native-mcp-{STAMP}.stderr.log').open('w', encoding='utf-8')
    process = subprocess.Popen([codex, 'app-server', 'proxy', '--sock',
                                'C:/Users/ekffu/.codex/app-server-control/app-server-control.sock'], stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, stderr=stderr)
    responses = queue.Queue()
    chunks = queue.Queue()

    def raw_reader():
        while True:
            data = process.stdout.read1(65536)
            chunks.put(data)
            if not data:
                return

    class ProxySocket:
        """Adapt the CLI's raw Unix-socket byte proxy to websocket-client on Windows."""
        def __init__(self):
            self.timeout = 15
            self.buffer = b''

        def send(self, data):
            count = process.stdin.write(data)
            process.stdin.flush()
            return count

        def recv(self, size):
            if not self.buffer:
                try:
                    self.buffer = chunks.get(timeout=self.timeout)
                except queue.Empty:
                    raise socket.timeout('Codex socket proxy timed out') from None
            data, self.buffer = self.buffer[:size], self.buffer[size:]
            return data

        def gettimeout(self):
            return self.timeout

        def settimeout(self, value):
            self.timeout = value

        def close(self):
            if not process.stdin.closed:
                process.stdin.close()

        def shutdown(self, how):
            self.close()

    threading.Thread(target=raw_reader, daemon=True).start()
    ws = websocket.WebSocket()

    def reader():
        while True:
            try:
                line = ws.recv()
                if not line:
                    break
                message = json.loads(line)
                # Ignore unrelated notifications instead of copying private thread events.
                if 'id' in message:
                    responses.put(message)
            except json.JSONDecodeError:
                pass
            except Exception:
                break
        responses.put({'transport_closed': True})

    counter = 0

    def send(message):
        ws.send(json.dumps(message, ensure_ascii=False))

    def request(method, params, timeout=180):
        nonlocal counter
        counter += 1
        call_id = counter
        REPORT['current_stage'] = method
        persist()
        # Codex app-server omits the JSON-RPC version member on the wire.
        send({'id': call_id, 'method': method, 'params': params})
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                message = responses.get(timeout=max(0.1, deadline-time.monotonic()))
            except queue.Empty:
                raise TimeoutError(f'No Codex response to {method} within {timeout}s') from None
            if message.get('transport_closed'):
                raise RuntimeError(f'Codex proxy closed during {method}')
            if message.get('id') != call_id:
                # A server request would require separate user approval; never auto-approve it.
                if 'method' in message:
                    send({'id': message['id'],
                          'error': {'code': -32601, 'message': 'Verification client cannot approve interactive requests'}})
                continue
            if 'error' in message:
                raise RuntimeError(f'{method}: {message["error"]}')
            return message.get('result')
        raise TimeoutError(method)

    try:
        # Unix control sockets use WebSocket frames and HTTP Upgrade, not JSONL.
        ws.connect('ws://localhost/', socket=ProxySocket(), suppress_origin=True, timeout=15)
        ws.settimeout(240)
        threading.Thread(target=reader, daemon=True).start()
        initialized = request('initialize', {'clientInfo': {'name': 'blender_environment_verifier',
                              'title': 'Blender MCP connection verification', 'version': '1.0'},
                              'capabilities': {'experimentalApi': True}}, timeout=30)
        send({'method': 'initialized', 'params': {}})
        REPORT['initialize'] = initialized
        persist()
        request('config/mcpServer/reload', {})
        status = request('mcpServerStatus/list', {'serverName': 'blender', 'threadId': thread_id,
                                                'detail': 'toolsAndAuthOnly'})
        REPORT['server_status'] = status
        persist()

        def call(tool, arguments):
            result = request('mcpServer/tool/call', {'threadId': thread_id, 'server': 'blender',
                                                   'tool': tool, 'arguments': arguments})
            text = '\n'.join(c.get('text', '') for c in result.get('content', []) if c.get('type') == 'text')
            if result.get('isError') or text.lstrip().lower().startswith(('error', 'could not', 'rejected')):
                raise RuntimeError(f'{tool}: {text}')
            return result, text

        for tool in ('get_addon_status', 'get_scene_info'):
            _, text = call(tool, {})
            REPORT['checks'].append({'tool': tool, 'status': 'passed', 'response': text})
            persist()
            print('Codex native MCP passed:', tool, flush=True)
        _, text = call('execute_blender_code', {'code': "import bpy, json\nprint('CODEX_NATIVE_BPY:' + json.dumps({'version': bpy.app.version_string, 'scene': bpy.context.scene.name, 'cube': bpy.data.objects.get('MCP_Test_Cube') is not None}))"})
        if 'CODEX_NATIVE_BPY:' not in text:
            raise RuntimeError('Native code tool did not return the bpy result marker')
        REPORT['checks'].append({'tool': 'execute_blender_code', 'status': 'passed', 'response': text})
        image_result, _ = call('look', {'mode': 'viewport', 'shading': 'material',
                                      'target': ['MCP_Test_Cube'], 'max_size': 768})
        images = []
        for index, content in enumerate(image_result.get('content', [])):
            if content.get('type') == 'image':
                payload = base64.b64decode(content['data'], validate=True)
                if not payload.startswith(b'\x89PNG\r\n\x1a\n'):
                    raise RuntimeError('Native capture is not PNG')
                image_path = ROOT / 'renders' / f'codex-native-viewport-{STAMP}-{index}.png'
                image_path.write_bytes(payload)
                images.append(str(image_path))
        if not images:
            raise RuntimeError('Native viewport tool returned no image')
        REPORT['checks'].append({'tool': 'look', 'status': 'passed', 'images': images})
        REPORT['native_mcp_status'] = 'passed'
        REPORT['visual_analysis'] = 'pending_actual_Codex_image_inspection'
    finally:
        # Detach the proxy connection only. Do not terminate the user's Codex app server.
        if process.stdin:
            process.stdin.close()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.terminate()
            process.wait(timeout=5)
        stderr.close()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        REPORT['native_mcp_status'] = 'failed'
        REPORT['error'] = repr(exc)
        print('Codex native MCP verification failed:', exc, file=sys.stderr)
    finally:
        REPORT['finished_at'] = datetime.now().astimezone().isoformat()
        persist()
        print('Report:', REPORT_PATH)
    sys.exit(0 if REPORT.get('native_mcp_status') == 'passed' else 1)
