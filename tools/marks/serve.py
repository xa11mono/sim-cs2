#!/usr/bin/env python3
"""Локальный HTTP-сервер sim-cs2 с постоянным хранением отметок на диске проекта.

Отметки сохраняются в tools/marks/saved/*.simmark.json (формат sim-cs2/mark-export),
поэтому они не зависят от порта (8077, 8080 и т.д.), origin и используемого браузера.
"""
import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import sys
from urllib.parse import unquote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAVED_DIR = os.path.join(ROOT, "tools", "marks", "saved")


def safe_id(name):
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", str(name or "").strip())
    return s.strip("._") or "mark"


def load_saved_marks():
    os.makedirs(SAVED_DIR, exist_ok=True)
    items = []
    for fn in sorted(os.listdir(SAVED_DIR)):
        if not fn.endswith(".json"):
            continue
        p = os.path.join(SAVED_DIR, fn)
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and data.get("format") == "sim-cs2/mark-export" and data.get("doc"):
                doc = dict(data["doc"])
                doc.setdefault("id", data.get("id") or fn[:-5])
                doc["raw"] = data
                items.append(doc)
        except Exception:
            pass
    return items


class SimHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/_api/marks":
            return self._send_json(200, {"ok": True, "dir": SAVED_DIR, "marks": load_saved_marks()})
        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/_api/marks":
            return self._send_json(404, {"ok": False, "error": "not found"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self._send_json(400, {"ok": False, "error": "bad content-length"})
        raw_bytes = self.rfile.read(length)
        try:
            payload = json.loads(raw_bytes.decode("utf-8"))
        except Exception as e:
            return self._send_json(400, {"ok": False, "error": str(e)})
        ex = payload.get("raw") if isinstance(payload, dict) and isinstance(payload.get("raw"), dict) else payload
        if not isinstance(ex, dict) or ex.get("format") != "sim-cs2/mark-export" or not isinstance(ex.get("doc"), dict):
            return self._send_json(400, {"ok": False, "error": "invalid sim-cs2/mark-export payload"})
        os.makedirs(SAVED_DIR, exist_ok=True)
        mark_id = safe_id(ex.get("id") or payload.get("id") or ("mark-" + str(ex["doc"].get("created") or "0")))
        out_path = os.path.join(SAVED_DIR, mark_id + ".simmark.json")
        tmp_path = out_path + ".tmp"
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(ex, f, ensure_ascii=False)
        os.replace(tmp_path, out_path)
        return self._send_json(200, {"ok": True, "id": mark_id, "path": out_path})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/_api/marks/"):
            return self._send_json(404, {"ok": False, "error": "not found"})
        mark_id = safe_id(unquote(parsed.path[len("/_api/marks/"):]))
        p = os.path.join(SAVED_DIR, mark_id + ".simmark.json")
        if os.path.exists(p):
            os.remove(p)
            return self._send_json(200, {"ok": True, "id": mark_id})
        return self._send_json(404, {"ok": False, "error": "not found"})

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), fmt % args))


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--directory", default=ROOT)
    args = ap.parse_args()
    os.makedirs(SAVED_DIR, exist_ok=True)
    serve_dir = os.path.abspath(args.directory)
    handler = functools.partial(SimHandler, directory=serve_dir)
    with ReusableTCPServer(("127.0.0.1", args.port), handler) as httpd:
        print(f"sim-cs2 server listening on http://127.0.0.1:{args.port}/ (marks -> {SAVED_DIR})", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
