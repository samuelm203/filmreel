"""Stands in for Backblaze B2 and Healthchecks.io in nightly-test.sh. Writes its port to standard output.

The id of the key says how it behaves: good, busy (the first upload fails), wrong, down, or by what it
may do: reads, deletes or useless.
"""

import base64
import hashlib
import json
import pathlib
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

received = pathlib.Path(sys.argv[1])
MORE = {"reads": ["readFiles"], "deletes": ["deleteFiles"]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def answer(self, status, body):
        content = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        address = f"http://127.0.0.1:{self.server.server_port}"
        if self.path.startswith("/ping/"):
            with open(received / "pings", "a") as pings:
                pings.write(self.path.removeprefix("/ping/") + "\n")
            return self.answer(200, "OK")
        if self.path != "/b2api/v4/b2_authorize_account":
            return self.answer(404, {})
        key, secret = base64.b64decode(self.headers["Authorization"].removeprefix("Basic ")).decode().split(":")
        if key == "wrong" or secret != "secret":
            return self.answer(401, {"code": "unauthorized"})
        allowed = {
            "buckets": [{"id": "bucket", "name": "copies"}],
            "capabilities": ["listBuckets", *([] if key == "useless" else ["writeFiles"]), *MORE.get(key, [])],
        }
        self.answer(200, {"authorizationToken": key, "apiInfo": {"storageApi": {"apiUrl": address, "allowed": allowed}}})

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        key = self.headers["Authorization"]
        address = f"http://127.0.0.1:{self.server.server_port}"
        if self.path == "/b2api/v4/b2_get_upload_url":
            if json.loads(body) != {"bucketId": "bucket"}:
                return self.answer(400, {"code": "bad_request"})
            return self.answer(200, {"uploadUrl": f"{address}/upload", "authorizationToken": key})
        if self.path != "/upload":
            return self.answer(404, {})
        busy = received / "was-busy"
        if key == "down" or (key == "busy" and not busy.exists()):
            busy.touch()
            return self.answer(503, {"code": "service_unavailable"})
        if self.headers["X-Bz-Content-Sha1"] != hashlib.sha1(body).hexdigest() or not self.headers["Content-Type"]:
            return self.answer(400, {"code": "bad_request"})
        file = received / self.headers["X-Bz-File-Name"]
        file.parent.mkdir(exist_ok=True)
        file.write_bytes(body)
        self.answer(200, {"fileName": self.headers["X-Bz-File-Name"]})


server = HTTPServer(("127.0.0.1", 0), Handler)
print(server.server_port, flush=True)
server.serve_forever()
