#!/usr/bin/env python3
"""Loopback-only, offline iHome fixture server. No HA or external proxy access."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
import argparse
ROOT = Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith('/ihome/'):
            name = path.removeprefix('/ihome/')
            allowed = {'ihome-cards.js','ihome-3d.js','three.module.min.js','floorplan-model.js','floorplan-document.js','floorplan-scene.js','floorplan-editor.js','floorplan.schema.json','floorplan-example.json'}
            if name not in allowed:
                self.send_error(404)
                return
            self.path = '/custom_components/ihome/frontend/' + name
        super().do_GET()
if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8129)
    args = parser.parse_args()
    ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()
