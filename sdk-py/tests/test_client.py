import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from evalforge import EvalForge


class FakeServer:
    def __init__(self, handler):
        self.requests = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get("content-length", 0))
                body = json.loads(self.rfile.read(length) or b"{}")
                outer.requests.append(
                    {"headers": {k.lower(): v for k, v in self.headers.items()}, "body": body}
                )
                status = handler(len(outer.requests))
                self.send_response(status)
                self.send_header("content-type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"accepted":1,"duplicates":0}')

            def log_message(self, *args):
                pass

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()


def make(server_url, **kw):
    return EvalForge(api_key=kw.pop("api_key", "ef_live_x"), base_url=server_url,
                     flush_interval=60, retry_base_delay=0.001, **kw)


class ClientTests(unittest.TestCase):
    def test_sends_events_with_the_api_key(self):
        s = FakeServer(lambda n: 202)
        ef = make(s.url)
        ef.track("chat", model="m", prompt_tokens=1)
        ef.shutdown()
        self.assertEqual(len(s.requests), 1)
        self.assertEqual(s.requests[0]["headers"]["x-api-key"], "ef_live_x")
        event = s.requests[0]["body"]["events"][0]
        self.assertEqual(event["name"], "chat")
        self.assertEqual(event["promptTokens"], 1)
        self.assertNotIn("output", event)  # unset fields are omitted
        s.stop()

    def test_retries_a_500_and_resends_the_same_event_id(self):
        s = FakeServer(lambda n: 500 if n == 1 else 202)
        ef = make(s.url)
        ef.track("chat")
        ef.shutdown()
        self.assertEqual(len(s.requests), 2)
        self.assertEqual(
            s.requests[0]["body"]["events"][0]["eventId"],
            s.requests[1]["body"]["events"][0]["eventId"],
        )
        s.stop()

    def test_does_not_retry_a_400_and_reports_it(self):
        s = FakeServer(lambda n: 400)
        errors = []
        ef = make(s.url, on_error=errors.append)
        ef.track("chat")
        ef.shutdown()
        self.assertEqual(len(s.requests), 1)
        self.assertEqual(len(errors), 1)
        s.stop()

    def test_trace_records_an_error_and_reraises(self):
        s = FakeServer(lambda n: 202)
        ef = make(s.url)

        def boom():
            raise ValueError("rate limit")

        with self.assertRaises(ValueError):
            ef.trace("chat", boom)
        ef.shutdown()
        event = s.requests[0]["body"]["events"][0]
        self.assertEqual(event["status"], "error")
        self.assertEqual(event["error"], "rate limit")
        s.stop()

    def test_trace_extracts_fields_and_returns_the_result(self):
        s = FakeServer(lambda n: 202)
        ef = make(s.url)
        result = ef.trace(
            "chat", lambda: {"text": "hi", "tokens": 7},
            model="demo",
            extract=lambda r: {"output": r["text"], "completion_tokens": r["tokens"]},
        )
        ef.shutdown()
        self.assertEqual(result["text"], "hi")
        event = s.requests[0]["body"]["events"][0]
        self.assertEqual(event["output"], "hi")
        self.assertEqual(event["completionTokens"], 7)
        self.assertEqual(event["status"], "ok")
        s.stop()

    def test_observe_decorator(self):
        s = FakeServer(lambda n: 202)
        ef = make(s.url)

        @ef.observe("greet", model="demo")
        def greet(name):
            return f"hello {name}"

        self.assertEqual(greet("ana"), "hello ana")
        ef.shutdown()
        self.assertEqual(s.requests[0]["body"]["events"][0]["name"], "greet")
        s.stop()

    def test_trims_oversized_fields(self):
        s = FakeServer(lambda n: 202)
        ef = make(s.url)
        ef.track("chat", input="x" * 10000)
        ef.shutdown()
        self.assertEqual(len(s.requests[0]["body"]["events"][0]["input"]), 5000)
        s.stop()

    def test_unreachable_server_never_raises_into_the_app(self):
        errors = []
        ef = EvalForge(api_key="k", base_url="http://127.0.0.1:1", flush_interval=60,
                       max_retries=1, retry_base_delay=0.001, on_error=errors.append)
        ef.track("chat")
        ef.shutdown()  # must return normally
        self.assertEqual(len(errors), 1)

    def test_queue_is_bounded(self):
        errors = []
        ef = EvalForge(api_key="k", base_url="http://127.0.0.1:1", flush_interval=60,
                       max_queue_size=3, max_batch_size=100, on_error=errors.append)
        for _ in range(5):
            ef.track("chat")
        self.assertEqual(len(ef._queue), 3)
        self.assertEqual(len(errors), 2)  # the two oldest events were dropped
        ef._closed = True


if __name__ == "__main__":
    unittest.main()