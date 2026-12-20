from __future__ import annotations

import asyncio
import io
import json
import queue
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import Response, StreamingResponse
from starlette.datastructures import Headers

from .agent_and_repair import subscribe_sse, unsubscribe_sse
from .server import RastreaHandler


class VercelRastreaHandler(RastreaHandler):
    serve_static = False

    def __init__(self, path: str, method: str, headers: Headers, body: bytes, client_host: str) -> None:
        self.path = path
        self.command = method
        self.headers = headers
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.client_address = (client_host, 0)
        self._response_status = 200
        self._response_headers: dict[str, str] = {}

    def _require_local_mcp_client(self) -> bool:
        return False

    def send_response(self, code: int, message: str | None = None) -> None:
        self._response_status = code

    def send_header(self, keyword: str, value: str) -> None:
        self._response_headers[keyword] = value

    def end_headers(self) -> None:
        return


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
    return response


@app.get("/api/investigations/{inv_id}/stream")
async def stream_investigation(inv_id: str) -> StreamingResponse:
    event_queue = subscribe_sse(inv_id)

    async def events():
        try:
            yield b": connected\n\n"
            while True:
                try:
                    event, data = await asyncio.to_thread(event_queue.get, timeout=15)
                    yield f"event: {event}\ndata: {json.dumps(data)}\n\n".encode("utf-8")
                except queue.Empty:
                    yield b": keepalive\n\n"
        finally:
            unsubscribe_sse(inv_id, event_queue)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


@app.api_route("/api/{api_path:path}", methods=["GET", "POST", "DELETE"])
async def dispatch_api(request: Request, api_path: str) -> Response:
    request_path = request.url.path
    if request.url.query:
        request_path = f"{request_path}?{request.url.query}"
    handler = VercelRastreaHandler(
        request_path,
        request.method,
        request.headers,
        await request.body(),
        request.client.host if request.client else "",
    )
    method = getattr(handler, f"do_{request.method}", None)
    if method is None:
        return Response(
            content=json.dumps({"error": "Method not allowed."}),
            status_code=405,
            media_type="application/json",
            headers={"Allow": "GET, POST, DELETE"},
        )
    method()
    return Response(
        content=handler.wfile.getvalue(),
        status_code=handler._response_status,
        headers=handler._response_headers,
    )
