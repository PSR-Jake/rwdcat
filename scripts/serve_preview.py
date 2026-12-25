#!/usr/bin/env python3
"""Serve the RWDCat checkout for local website review."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--host', default='127.0.0.1')
parser.add_argument('--port', type=int, default=8000)
parser.add_argument('--strictPort', action='store_true', help=argparse.SUPPRESS)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
class NoCacheHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.csv': 'text/csv; charset=utf-8'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        super().end_headers()


handler = partial(NoCacheHandler, directory=root)
with ThreadingHTTPServer((args.host, args.port), handler) as server:
    print(f'RWDCat preview at http://{args.host}:{server.server_port}/', flush=True)
    server.serve_forever()
