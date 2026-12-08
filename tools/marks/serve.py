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
import shutil
import socketserver
import sys
from urllib.parse import parse_qs, unquote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAVED_DIR = os.path.join(ROOT, "tools", "marks", "saved")
NADES_AI_DIRS = []
_MARKS_META_CACHE = {}  # fn -> (mtime_ns, size, doc_meta)
_STATIC_CACHE_EXTS = (".bin", ".woff2", ".png", ".wasm")
_COPY_BUF_BYTES = 1024 * 1024


def _resolve_nades_ai(path_only):
    rel = unquote(path_only[len("/data/nades_ai/"):]).lstrip("/\\")
    if not rel or "\x00" in rel:
        return None
    for base in NADES_AI_DIRS:
        base_real = os.path.realpath(base)
        cand = os.path.realpath(os.path.join(base_real, rel))
        try:
            if os.path.commonpath([base_real, cand]) == base_real and os.path.isfile(cand):
                return cand
        except ValueError:
            continue
    return None


def safe_id(name):
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", str(name or "").strip())
    return s.strip("._") or "mark"


def _mark_id_from_fn(fn):
    if fn.endswith(".simmark.json"):
        return fn[:-13]
    if fn.endswith(".json"):
        return fn[:-5]
    return fn


def load_saved_marks(full=False):
    os.makedirs(SAVED_DIR, exist_ok=True)
    items = []
    seen = set()
    for fn in sorted(os.listdir(SAVED_DIR)):
        if not fn.endswith(".json"):
            continue
        seen.add(fn)
        p = os.path.join(SAVED_DIR, fn)
        try:
            st = os.stat(p)
        except OSError:
            continue
        sig = (st.st_mtime_ns, st.st_size)
        if full:
            try:
                with open(p, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if isinstance(data, dict) and data.get("format") == "sim-cs2/mark-export" and data.get("doc"):
                    doc = dict(data["doc"])
                    mid = data.get("id") or _mark_id_from_fn(fn)
                    doc.setdefault("id", mid)
                    doc["serverId"] = safe_id(mid)
                    doc["sizeBytes"] = st.st_size
                    doc["raw"] = data
                    items.append(doc)
            except Exception:
                pass
            continue
        cached = _MARKS_META_CACHE.get(fn)
        if cached and cached[0] == sig:
            if cached[1] is not None:
                items.append(cached[1])
            continue
        meta_doc = None
        try:
            with open(p, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and data.get("format") == "sim-cs2/mark-export" and isinstance(data.get("doc"), dict):
                meta_doc = dict(data["doc"])
                meta_doc.pop("raw", None)
                mid = data.get("id") or _mark_id_from_fn(fn)
                meta_doc.setdefault("id", mid)
                meta_doc["serverId"] = safe_id(mid)
                meta_doc["sizeBytes"] = st.st_size
        except Exception:
            meta_doc = None
        _MARKS_META_CACHE[fn] = (sig, meta_doc)
        if meta_doc is not None:
            items.append(meta_doc)
    for stale in [k for k in _MARKS_META_CACHE if k not in seen]:
        del _MARKS_META_CACHE[stale]
    return items


def find_saved_mark_path(mark_id):
    sid = safe_id(mark_id)
    for cand in (sid + ".simmark.json", sid + ".json"):
        p = os.path.join(SAVED_DIR, cand)
        if os.path.isfile(p):
            return p
    return None


class SimHandler(http.server.SimpleHTTPRequestHandler):
    def _is_cacheable_static(self, path_only):
        return path_only.lower().endswith(_STATIC_CACHE_EXTS)

    def end_headers(self):
        parsed = urlparse(self.path)
        if not getattr(self, "_cache_header_sent", False):
            if self._is_cacheable_static(parsed.path):
                self.send_header("Cache-Control", "public, max-age=3600")
            else:
                self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_static_fast(self, parsed_path, head_only=False):
        fs_path = self.translate_path(parsed_path)
        if not os.path.isfile(fs_path):
            self.send_error(404, "File not found")
            return
        st = os.stat(fs_path)
        etag = f'W/"{st.st_size}-{st.st_mtime_ns}"'
        inm = self.headers.get("If-None-Match")
        if inm and inm.strip() == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", "public, max-age=3600")
            self._cache_header_sent = True
            self.end_headers()
            return
        ctype = self.guess_type(fs_path)
        size = st.st_size
        rng = self.headers.get("Range")
        start, end = 0, size - 1
        status = 200
        if rng and rng.startswith("bytes="):
            m = re.match(r"bytes=(\d*)-(\d*)", rng.strip())
            if m:
                s0, s1 = m.group(1), m.group(2)
                if s0 != "":
                    start = int(s0)
                    end = int(s1) if s1 != "" else size - 1
                elif s1 != "":
                    start = max(0, size - int(s1))
                    end = size - 1
                if start >= size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.end_headers()
                    return
                end = min(end, size - 1)
                status = 206
        length = max(0, end - start + 1)
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", "public, max-age=3600")
        self._cache_header_sent = True
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(length))
        self.end_headers()
        if head_only:
            return
        with open(fs_path, "rb") as f:
            if start:
                f.seek(start)
            rem = length
            while rem > 0:
                chunk = f.read(min(_COPY_BUF_BYTES, rem))
                if not chunk:
                    break
                self.wfile.write(chunk)
                rem -= len(chunk)

    def _serve_nades_ai(self, path_only, head_only=False):
        p = _resolve_nades_ai(path_only)
        if not p:
            return self._send_json(404, {"ok": False, "error": "not found"})
        st = os.stat(p)
        ctype = "application/json; charset=utf-8" if p.lower().endswith(".json") else self.guess_type(p)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(st.st_size))
        self.end_headers()
        if head_only:
            return
        with open(p, "rb") as f:
            shutil.copyfileobj(f, self.wfile, _COPY_BUF_BYTES)

    def do_HEAD(self):
        self._cache_header_sent = False
        parsed = urlparse(self.path)
        if parsed.path == "/favicon.ico" and not os.path.isfile(self.translate_path("/favicon.ico")):
            self.send_response(204)
            self.end_headers()
            return
        if parsed.path.startswith("/data/nades_ai/"):
            return self._serve_nades_ai(parsed.path, head_only=True)
        if self._is_cacheable_static(parsed.path):
            return self._serve_static_fast(parsed.path, head_only=True)
        return super().do_HEAD()

    def do_GET(self):
        self._cache_header_sent = False
        parsed = urlparse(self.path)
        if parsed.path == "/favicon.ico" and not os.path.isfile(self.translate_path("/favicon.ico")):
            self.send_response(204)
            self.end_headers()
            return
        if parsed.path.startswith("/data/nades_ai/"):
            return self._serve_nades_ai(parsed.path, head_only=False)
        if parsed.path == "/_api/marks":
            qs = parse_qs(parsed.query or "")
            full = qs.get("full", ["0"])[0] in ("1", "true", "yes")
            return self._send_json(200, {"ok": True, "dir": SAVED_DIR, "mode": "full" if full else "meta", "marks": load_saved_marks(full=full)})
        if parsed.path.startswith("/_api/marks/"):
            mark_id = unquote(parsed.path[len("/_api/marks/"):])
            p = find_saved_mark_path(mark_id)
            if not p:
                return self._send_json(404, {"ok": False, "error": "not found"})
            st = os.stat(p)
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(st.st_size))
            self.end_headers()
            with open(p, "rb") as f:
                shutil.copyfileobj(f, self.wfile, _COPY_BUF_BYTES)
            return
        if self._is_cacheable_static(parsed.path):
            return self._serve_static_fast(parsed.path)
        return super().do_GET()

    def do_POST(self):
        self._cache_header_sent = False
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
        _MARKS_META_CACHE.pop(os.path.basename(out_path), None)
        return self._send_json(200, {"ok": True, "id": mark_id, "path": out_path})

    def do_DELETE(self):
        self._cache_header_sent = False
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/_api/marks/"):
            return self._send_json(404, {"ok": False, "error": "not found"})
        mark_id = safe_id(unquote(parsed.path[len("/_api/marks/"):]))
        p = os.path.join(SAVED_DIR, mark_id + ".simmark.json")
        if os.path.exists(p):
            os.remove(p)
            _MARKS_META_CACHE.pop(os.path.basename(p), None)
            return self._send_json(200, {"ok": True, "id": mark_id})
        return self._send_json(404, {"ok": False, "error": "not found"})

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), fmt % args))


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    global SAVED_DIR, NADES_AI_DIRS
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--directory", default=ROOT)
    ap.add_argument("--marks-dir", default=None)
    ap.add_argument("--nades-ai-dir", default=None)
    args = ap.parse_args()
    if args.marks_dir:
        SAVED_DIR = os.path.abspath(args.marks_dir)
    os.makedirs(SAVED_DIR, exist_ok=True)
    serve_dir = os.path.abspath(args.directory)
    cand_dirs = []
    if args.nades_ai_dir:
        cand_dirs.append(os.path.abspath(args.nades_ai_dir))
    cand_dirs.append(os.path.join(serve_dir, "data", "nades_ai"))
    cand_dirs.append(os.path.abspath(os.path.join(serve_dir, "..", "..", "data", "nades_ai")))
    NADES_AI_DIRS = [d for i, d in enumerate(cand_dirs) if d not in cand_dirs[:i] and os.path.isdir(d)]
    handler = functools.partial(SimHandler, directory=serve_dir)
    with ReusableTCPServer(("127.0.0.1", args.port), handler) as httpd:
        print(f"sim-cs2 server listening on http://127.0.0.1:{args.port}/ (marks -> {SAVED_DIR})", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
