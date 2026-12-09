from __future__ import annotations

import atexit
import functools
import json
import math
import random
import threading
import time
import urllib.error
import urllib.request
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any, Callable, Deque, Dict, Optional

# These mirror the limits of POST /v1/ingest/events. One oversized field would
# make the API reject the WHOLE batch, so the SDK trims instead.
_LIMITS = {"id": 100, "name": 200, "short": 100, "text": 5000, "error": 2000}


def _cut(value: Optional[str], limit: int) -> Optional[str]:
    if value is None:
        return None
    return str(value)[:limit]


def _num(value: Optional[float]) -> Optional[float]:
    if value is None:
        return None
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(value):
        return None
    return max(0.0, value)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class EvalForge:
    def __init__(
        self,
        api_key: str,
        base_url: str = "http://localhost:3000",
        flush_interval: float = 2.0,
        max_batch_size: int = 50,
        max_queue_size: int = 1000,
        max_retries: int = 3,
        retry_base_delay: float = 0.5,
        timeout: float = 10.0,
        on_error: Optional[Callable[[Exception], None]] = None,
    ) -> None:
        if not api_key:
            raise ValueError("EvalForge: api_key is required")
        self._api_key = api_key
        self._url = base_url.rstrip("/") + "/v1/ingest/events"
        self._flush_interval = flush_interval
        self._max_batch_size = min(max_batch_size, 100)  # the API accepts at most 100
        self._max_queue_size = max_queue_size
        self._max_retries = max_retries
        self._retry_base_delay = retry_base_delay
        self._timeout = timeout
        self._on_error = on_error

        self._queue: Deque[Dict[str, Any]] = deque()
        self._lock = threading.Lock()        # protects the queue
        self._send_lock = threading.Lock()   # one drain at a time
        self._wake = threading.Event()
        self._closed = False

        self._worker = threading.Thread(target=self._run, name="evalforge-worker", daemon=True)
        self._worker.start()
        atexit.register(self.shutdown)

    # ---------------------------------------------------------------- public

    def track(
        self,
        name: str,
        *,
        trace_id: Optional[str] = None,
        model: Optional[str] = None,
        provider: Optional[str] = None,
        input: Optional[str] = None,
        output: Optional[str] = None,
        prompt_tokens: Optional[float] = None,
        completion_tokens: Optional[float] = None,
        latency_ms: Optional[float] = None,
        cost_usd: Optional[float] = None,
        status: str = "ok",
        error: Optional[str] = None,
        started_at: Optional[datetime] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> str:
        """Record one event. Returns its event id. Never raises."""
        if self._closed:
            return ""
        try:
            event_id = str(uuid.uuid4())

            if metadata is not None:
                try:
                    json.dumps(metadata)
                except (TypeError, ValueError):
                    metadata = None  # not serializable: drop it instead of failing

            if started_at is None:
                started = _now_iso()
            else:
                if started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
                started = started_at.astimezone(timezone.utc).isoformat(
                    timespec="milliseconds"
                ).replace("+00:00", "Z")

            raw = {
                "eventId": event_id,
                "traceId": _cut(trace_id, _LIMITS["id"]) or str(uuid.uuid4()),
                "name": _cut(name, _LIMITS["name"]) or "unnamed",
                "model": _cut(model, _LIMITS["short"]),
                "provider": _cut(provider, _LIMITS["short"]),
                "input": _cut(input, _LIMITS["text"]),
                "output": _cut(output, _LIMITS["text"]),
                "promptTokens": _num(prompt_tokens),
                "completionTokens": _num(completion_tokens),
                "latencyMs": _num(latency_ms),
                "costUsd": _num(cost_usd),
                "status": "error" if status == "error" else "ok",
                "error": _cut(error, _LIMITS["error"]),
                "startedAt": started,
                "metadata": metadata,
            }
            event = {k: v for k, v in raw.items() if v is not None}

            with self._lock:
                if len(self._queue) >= self._max_queue_size:
                    self._queue.popleft()
                    self._report(RuntimeError("EvalForge: queue full, dropped the oldest event"))
                self._queue.append(event)
                should_wake = len(self._queue) >= self._max_batch_size
            if should_wake:
                self._wake.set()
            return event_id
        except Exception as exc:  # tracking must never break the app
            self._report(exc)
            return ""

    def trace(
        self,
        name: str,
        fn: Callable[[], Any],
        *,
        extract: Optional[Callable[[Any], Dict[str, Any]]] = None,
        **fields: Any,
    ) -> Any:
        """Time a call, record it, and return its result. Re-raises its errors.

        `extract(result)` may return extra fields (output, prompt_tokens, ...).
        """
        started = datetime.now(timezone.utc)
        t0 = time.perf_counter()
        try:
            result = fn()
        except Exception as exc:
            self.track(
                name,
                **fields,
                status="error",
                error=str(exc),
                latency_ms=round((time.perf_counter() - t0) * 1000),
                started_at=started,
            )
            raise  # the developer's own error is never swallowed

        extra: Dict[str, Any] = {}
        if extract is not None:
            try:
                extra = dict(extract(result) or {})
            except Exception as exc:
                self._report(exc)
        merged = {**fields, **extra}
        for reserved in ("status", "error", "latency_ms", "started_at"):
            merged.pop(reserved, None)
        self.track(
            name,
            **merged,
            status="ok",
            latency_ms=round((time.perf_counter() - t0) * 1000),
            started_at=started,
        )
        return result

    def observe(self, name: str, **fields: Any) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        """Decorator form of trace():  @ef.observe("chat", model="gpt-4o-mini")"""

        def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
            @functools.wraps(fn)
            def wrapper(*args: Any, **kwargs: Any) -> Any:
                return self.trace(name, lambda: fn(*args, **kwargs), **fields)

            return wrapper

        return decorator

    def flush(self) -> None:
        """Send everything that is queued now (blocks until done)."""
        with self._send_lock:
            while True:
                with self._lock:
                    if not self._queue:
                        return
                    count = min(self._max_batch_size, len(self._queue))
                    batch = [self._queue.popleft() for _ in range(count)]
                self._send(batch)

    def shutdown(self) -> None:
        """Call before your process exits so the last events are sent."""
        if self._closed:
            return
        self._closed = True
        self._wake.set()
        if self._worker.is_alive() and threading.current_thread() is not self._worker:
            self._worker.join(timeout=5)
        try:
            self.flush()
        except Exception as exc:
            self._report(exc)

    def __enter__(self) -> "EvalForge":
        return self

    def __exit__(self, *exc_info: Any) -> None:
        self.shutdown()

    # --------------------------------------------------------------- private

    def _run(self) -> None:
        while not self._closed:
            self._wake.wait(self._flush_interval)
            self._wake.clear()
            try:
                self.flush()
            except Exception as exc:
                self._report(exc)

    def _send(self, batch: list) -> None:
        body = json.dumps({"events": batch}).encode("utf-8")
        last_error: Optional[Exception] = None

        for attempt in range(self._max_retries + 1):
            try:
                request = urllib.request.Request(
                    self._url,
                    data=body,
                    method="POST",
                    headers={"content-type": "application/json", "x-api-key": self._api_key},
                )
                with urllib.request.urlopen(request, timeout=self._timeout):
                    return  # 2xx
            except urllib.error.HTTPError as exc:
                # 4xx (except 429) means the request itself is wrong: retrying can't help.
                if 400 <= exc.code < 500 and exc.code != 429:
                    self._report(RuntimeError(f"EvalForge: batch rejected with status {exc.code}"))
                    return
                last_error = RuntimeError(f"EvalForge: server answered {exc.code}")
            except (urllib.error.URLError, OSError, TimeoutError) as exc:
                last_error = exc  # network error or timeout

            if attempt < self._max_retries:
                delay = min(30.0, self._retry_base_delay * (2 ** attempt))
                time.sleep(delay + random.random() * delay * 0.25)  # jitter

        self._report(RuntimeError(f"EvalForge: gave up after retries ({last_error})"))

    def _report(self, err: Exception) -> None:
        try:
            if self._on_error is not None:
                self._on_error(err)
        except Exception:
            pass  # a broken callback must never break the app