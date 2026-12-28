# Runs the site on this computer, with the AI helpers:
#   python3 tools/run-local.py
# The OpenAI key stays in a private file outside the project, never in the code.
import importlib.util
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 8797
SITE = Path(__file__).resolve().parent.parent
KEY_FILE = Path.home() / '.shop-maintenance' / 'openai-key'


def load(name):
    spec = importlib.util.spec_from_file_location(name, SITE / 'api' / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


HELPERS = {f'/api/{name}': load(name) for name in ('labels', 'manual', 'maintenance', 'download', 'signin')}


def get_key_ready():
    if KEY_FILE.exists():
        os.environ['OPENAI_API_KEY'] = KEY_FILE.read_text().strip()


class LocalSite(SimpleHTTPRequestHandler):
    def do_POST(self):
        helper = HELPERS.get(self.path)
        if not hasattr(getattr(helper, 'handler', None), 'do_POST'):
            self.send_error(404)
            return
        get_key_ready()
        helper.handler.do_POST(self)

    def do_GET(self):
        if self.path.split('?')[0] == '/api/download':
            get_key_ready()
            HELPERS['/api/download'].handler.do_GET(self)
        else:
            super().do_GET()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    print(f'Shop Maintenance is at http://localhost:{PORT}')
    ThreadingHTTPServer(('127.0.0.1', PORT), partial(LocalSite, directory=str(SITE))).serve_forever()
