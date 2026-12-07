#!/usr/bin/env python3
"""Loopback-only, offline iHome fixture server. No HA or external proxy access."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
import argparse

ROOT = Path(__file__).resolve().parents[1]
ALLOWED_IHOME_FILES = frozenset({
    'ihome-cards.js',
    'ihome-3d.js',
    'three.module.min.js',
    'floorplan-model.js',
    'floorplan-document.js',
    'floorplan-scene.js',
    'floorplan-editor.js',
    'floorplan.schema.json',
    'floorplan-example.json',
})
ALLOWED_DEV_FILES = frozenset({
    'floorplan_config_preview.html',
    'floorplan_smoke.js',
})


def resolve_fixture_route(raw_path: str) -> str | None:
    """Resolve a request path against explicit static whitelists; reject traversal."""
    path = urlsplit(raw_path).path
    if '%' in path or '\\' in path or '..' in path.split('/'):
        return None
    if path.startswith('/ihome/'):
        name = path.removeprefix('/ihome/')
        if name in ALLOWED_IHOME_FILES:
            return '/custom_components/ihome/frontend/' + name
        return None
    if path.startswith('/dev/'):
        name = path.removeprefix('/dev/')
        if name in ALLOWED_DEV_FILES:
            return '/dev/' + name
        return None
    return None


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def _resolve_or_404(self) -> bool:
        resolved = resolve_fixture_route(self.path)
        if resolved is None:
            self.send_error(404)
            return False
        self.path = resolved
        return True

    def do_GET(self):
        if not self._resolve_or_404():
            return
        super().do_GET()

    def do_HEAD(self):
        if not self._resolve_or_404():
            return
        super().do_HEAD()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8129)
    args = parser.parse_args()
    ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()
