from __future__ import annotations

import json
import logging
import os
import signal
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


LOGGER = logging.getLogger("papert-worker")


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
