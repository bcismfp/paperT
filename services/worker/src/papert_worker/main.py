from __future__ import annotations

import json
import logging
import os
import signal
import threading
import time
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from papert_worker.citation_check import CitationCheckError, MAX_DOCX_BYTES, check_docx


LOGGER = logging.getLogger("papert-worker")
MAX_MULTIPART_OVERHEAD = 1024 * 1024


class HealthHandler(BaseHTTPRequestHandler):
    server_version = "paperT-worker/0.1"

    def do_GET(self) -> None:  # noqa: N802 - name required by BaseHTTPRequestHandler
        if self.path != "/healthz":
            self.send_error(404, "not found")
            return
        payload = {
            "status": "ok",
            "service": "worker",
            "queue": "in-memory",
            "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802 - name required by BaseHTTPRequestHandler
        if self.path != "/api/v1/citation-check":
            self.send_error(404, "not found")
            return

        raw_length = self.headers.get("Content-Length")
        transfer_encoding = self.headers.get("Transfer-Encoding", "").lower()
        is_chunked = transfer_encoding.split(",")[-1].strip() == "chunked"
        if raw_length is None and not is_chunked:
            self._send_json(411, {"error": "上传请求缺少文件长度。"})
            return
        if raw_length is not None:
            try:
                content_length = int(raw_length)
            except ValueError:
                self._send_json(400, {"error": "上传请求长度无效。"})
                return
            if content_length <= 0:
                self._send_json(400, {"error": "上传文件为空。"})
                return
            if content_length > MAX_DOCX_BYTES + MAX_MULTIPART_OVERHEAD:
                self._send_json(413, {"error": "上传内容超过限制，DOCX 文件不能大于 10 MB。"})
                return

        content_type = self.headers.get("Content-Type", "")
        if "multipart/form-data" not in content_type.lower():
            self._send_json(400, {"error": "请通过文件上传方式提交 DOCX。"})
            return

        try:
            body = self._read_multipart_body(is_chunked)
            envelope = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("utf-8")
            message = BytesParser(policy=policy.default).parsebytes(envelope + body)
            if not message.is_multipart():
                raise CitationCheckError("上传内容格式无效，请重试。")
            uploaded_part = next(
                (part for part in message.iter_parts() if part.get_param("name", header="content-disposition") == "file"),
                None,
            )
            if uploaded_part is None:
                raise CitationCheckError("没有收到名为 file 的 DOCX 文件。")
            filename = uploaded_part.get_filename() or "document.docx"
            content = uploaded_part.get_payload(decode=True) or b""
            result = check_docx(filename, content)
        except CitationCheckError as error:
            self._send_json(error.status, {"error": str(error)})
            return
        except Exception:
            LOGGER.exception("DOCX citation check failed")
            self._send_json(400, {"error": "DOCX 解析失败，请确认文件能在 Word 或 WPS 中打开后重试。"})
            return
        self._send_json(200, result)

    def _read_multipart_body(self, is_chunked: bool) -> bytes:
        maximum = MAX_DOCX_BYTES + MAX_MULTIPART_OVERHEAD
        if not is_chunked:
            content_length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(content_length)
            if len(body) != content_length:
                raise CitationCheckError("上传文件未完整接收，请重试。")
            return body

        chunks: list[bytes] = []
        total = 0
        while True:
            size_line = self.rfile.readline(128).strip().split(b";", 1)[0]
            try:
                chunk_size = int(size_line, 16)
            except ValueError as error:
                raise CitationCheckError("上传请求分块格式无效。") from error
            if chunk_size == 0:
                while self.rfile.readline(8192) not in {b"\r\n", b"\n", b""}:
                    pass
                break
            total += chunk_size
            if total > maximum:
                raise CitationCheckError("上传内容超过限制，DOCX 文件不能大于 10 MB。", 413)
            chunk = self.rfile.read(chunk_size)
            if len(chunk) != chunk_size or self.rfile.read(2) != b"\r\n":
                raise CitationCheckError("上传文件未完整接收，请重试。")
            chunks.append(chunk)
        if total == 0:
            raise CitationCheckError("上传文件为空。")
        return b"".join(chunks)

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        LOGGER.debug("worker http: %s", format % args)


class Worker:
    """可停止的开发 Worker。

    当前阶段先提供可观测的心跳和健康检查。后续接入任务表后，
    可以把 ``poll_once`` 替换为 PostgreSQL 的 SKIP LOCKED 领取逻辑。
    """

    def __init__(self, interval: float = 5.0, host: str = "127.0.0.1", port: int = 8090) -> None:
        self.interval = max(0.5, interval)
        self.host = host
        self.port = port
        self.stop_event = threading.Event()
        self.http_server: ThreadingHTTPServer | None = None

    def stop(self, *_args: object) -> None:
        if self.stop_event.is_set():
            return
        LOGGER.info("stopping worker")
        self.stop_event.set()
        if self.http_server is not None:
            self.http_server.shutdown()

    def poll_once(self) -> None:
        LOGGER.info("worker heartbeat; task queue is not connected yet")

    def serve_health(self) -> None:
        self.http_server = ThreadingHTTPServer((self.host, self.port), HealthHandler)
        LOGGER.info("worker health endpoint listening at http://%s:%s/healthz", self.host, self.port)
        self.http_server.serve_forever(poll_interval=0.5)

    def run(self) -> None:
        health_thread = threading.Thread(target=self.serve_health, name="worker-health", daemon=True)
        health_thread.start()
        while not self.stop_event.is_set():
            self.poll_once()
            self.stop_event.wait(self.interval)
        if self.http_server is not None:
            self.http_server.server_close()
        health_thread.join(timeout=2)


def parse_addr(value: str) -> tuple[str, int]:
    host, separator, raw_port = value.rpartition(":")
    if not separator:
        return value, 8090
    try:
        return host or "127.0.0.1", int(raw_port)
    except ValueError as error:
        raise ValueError(f"invalid worker address: {value}") from error


def main() -> None:
    logging.basicConfig(
        level=os.getenv("PAPERT_LOG_LEVEL", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    interval = float(os.getenv("PAPERT_WORKER_POLL_SECONDS", "5"))
    host, port = parse_addr(os.getenv("PAPERT_WORKER_ADDR", "127.0.0.1:8090"))
    worker = Worker(interval=interval, host=host, port=port)
    signal.signal(signal.SIGINT, worker.stop)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, worker.stop)
    LOGGER.info("paperT worker started")
    try:
        worker.run()
    finally:
        LOGGER.info("paperT worker stopped")


if __name__ == "__main__":
    main()
