# /// script
# requires-python = ">=3.11"
# dependencies = ["webrouter>=0.17,<0.18"]
# ///
"""A keyless, search-only WebRouter endpoint for Deep Research.

Run it with `uv run scripts/webrouter-search.py`. It serves one route,
POST /search {"query": "...", "max_results": 5}, and answers
{"results": [{"url", "title", "content"}]}.

WebRouter is built with use_environment=False, so it reads no API key from
the environment (the library never reads .env files) and searches only
through its vendors' keyless tiers: nothing is billed to anyone's account.
Nothing but search is served.
"""

import hmac
import ipaddress
import json
import os
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from web_router import WebRouter

HOST = os.environ.get("WEBROUTER_HOST", "127.0.0.1")
PORT = int(os.environ.get("WEBROUTER_PORT", "8000"))
TOKEN = os.environ.get("WEBROUTER_TOKEN", "")
MAX_BODY_BYTES = 4096
MAX_QUERY_CHARS = 1000
MAX_RESULTS = 20


def is_loopback(host: str) -> bool:
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def search(query: str, max_results: int) -> list[dict[str, str]]:
    with WebRouter(use_environment=False) as router:
        response = router.search(query, max_results=max_results, data_apis=False)
    return [
        {"url": result.url, "title": result.title, "content": result.content or result.description}
        for result in response.results
    ]


class SearchHandler(BaseHTTPRequestHandler):
    def send_json(self, status: HTTPStatus, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def refuse(self, status: HTTPStatus, message: str) -> None:
        self.send_json(status, {"error": message})

    def do_POST(self) -> None:
        if self.path != "/search":
            return self.refuse(HTTPStatus.NOT_FOUND, "Only POST /search is served")
        if TOKEN and not hmac.compare_digest(
            self.headers.get("Authorization", ""), f"Bearer {TOKEN}"
        ):
            return self.refuse(HTTPStatus.UNAUTHORIZED, "Wrong or missing token")
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= MAX_BODY_BYTES:
            return self.refuse(HTTPStatus.BAD_REQUEST, "Send a JSON body of at most 4 KB")
        try:
            request = json.loads(self.rfile.read(length))
        except ValueError:
            return self.refuse(HTTPStatus.BAD_REQUEST, "The body is not JSON")
        query = request.get("query") if isinstance(request, dict) else None
        max_results = request.get("max_results", 5) if isinstance(request, dict) else None
        if not isinstance(query, str) or not 0 < len(query.strip()) <= MAX_QUERY_CHARS:
            return self.refuse(HTTPStatus.BAD_REQUEST, "query must be a non-empty string")
        if isinstance(max_results, bool) or not isinstance(max_results, int):
            return self.refuse(HTTPStatus.BAD_REQUEST, "max_results must be a whole number")
        try:
            results = search(query, min(max(max_results, 1), MAX_RESULTS))
        except Exception as error:  # every vendor failed, or none answered in time
            return self.refuse(HTTPStatus.BAD_GATEWAY, f"WebRouter search failed: {error}")
        self.send_json(HTTPStatus.OK, {"results": results})

    def do_GET(self) -> None:
        self.refuse(HTTPStatus.METHOD_NOT_ALLOWED, "Only POST /search is served")

    do_PUT = do_DELETE = do_PATCH = do_GET


def main() -> None:
    # Reachable beyond this machine, it would let anyone search through it.
    if not is_loopback(HOST) and not TOKEN:
        sys.exit("Set WEBROUTER_TOKEN before listening on a non-loopback address")
    server = ThreadingHTTPServer((HOST, PORT), SearchHandler)
    print(f"WebRouter keyless search on http://{HOST}:{PORT}/search", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
