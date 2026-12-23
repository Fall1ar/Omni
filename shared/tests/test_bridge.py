import io
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from omni_sdk.bridge import OmniBridge


class EchoBridge(OmniBridge):
    def on_request(self, method, params):
        if method == "fail":
            raise ValueError("expected failure")
        return {"method": method, "params": params}


class OmniBridgeTests(unittest.TestCase):
    def run_bridge(self, input_lines):
        output = io.BytesIO()
        bridge = EchoBridge()
        with (
            patch("sys.stdin", io.StringIO(input_lines)),
            patch("sys.stdout", SimpleNamespace(buffer=output)),
            patch("sys.stderr", io.StringIO()),
        ):
            bridge.run()
        return [json.loads(line) for line in output.getvalue().decode().splitlines()]

    def test_malformed_json_values_and_requests_do_not_stop_the_loop(self):
        messages = [
            "null",
            "[]",
            "17",
            '{"type":"request","method":"missing-id","params":{}}',
            '{"type":"request","id":"","method":"empty-id","params":{}}',
            '{"type":"request","id":"missing-method","params":{}}',
            '{"type":"request","id":"bad-params","method":"echo","params":[]}',
            '{"type":"request","id":"ok","method":"echo","params":{"n":1}}',
            '{"type":"request","id":"defaults","method":"echo"}',
        ]

        output = self.run_bridge("\n".join(messages) + "\n")

        self.assertEqual(output[0], {"type": "ready"})
        self.assertEqual(
            [message["type"] for message in output[1:]],
            ["log", "log", "log", "log", "log", "log", "log", "response", "response"],
        )
        self.assertEqual(output[-2]["id"], "ok")
        self.assertEqual(output[-2]["result"], {"method": "echo", "params": {"n": 1}})
        self.assertEqual(output[-1]["id"], "defaults")
        self.assertEqual(output[-1]["result"], {"method": "echo", "params": {}})

    def test_supported_response_error_and_log_shapes_are_preserved(self):
        output = self.run_bridge(
            '{"type":"request","id":"response-id","method":"echo","params":{}}\n'
            '{"type":"request","id":"error-id","method":"fail","params":{}}\n'
        )

        self.assertEqual(output[0], {"type": "ready"})
        self.assertEqual(
            [message["type"] for message in output[1:]],
            ["response", "error", "log"],
        )
        self.assertEqual(output[1]["id"], "response-id")
        self.assertEqual(output[2]["id"], "error-id")
        self.assertEqual(output[2]["code"], 1000)
        self.assertEqual(output[3]["level"], "error")


if __name__ == "__main__":
    unittest.main()
