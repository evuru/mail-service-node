import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from kor_send import KorSend, KorSendV1, KorSendAccount, KorSendDevice, KorSendError, verify_webhook, sign_webhook, WebhookVerificationError  # noqa: E402

SPEC = json.load(open(os.path.join(os.path.dirname(__file__), "../../spec/kor-send.sdk.json")))


class Fake:
    """Records calls and answers from a queue (the last answer repeats)."""
    def __init__(self, *replies):
        self.replies = list(replies) or [(200, {"object": "list", "data": [], "has_more": False})]
        self.calls = []

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append({"method": method, "url": url, "headers": headers, "body": json.loads(body) if body else None})
        status, payload = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        raw = payload if isinstance(payload, str) else json.dumps(payload)
        return status, {"Content-Type": "text/plain" if isinstance(payload, str) else "application/json"}, raw.encode()


def ks(fake, key="k"):
    return KorSend(key, base_url="https://api.test", transport=fake, max_retries=2)


class ClientTests(unittest.TestCase):
    def test_send(self):
        f = Fake((200, {"id": "em_1"}))
        self.assertEqual(ks(f, "ks_live_x").emails.send({"to": "a@b.test", "subject": "s", "text": "t"}, idempotency_key="o1"), {"id": "em_1"})
        c = f.calls[0]
        self.assertEqual((c["method"], c["url"]), ("POST", "https://api.test/v2/emails"))
        self.assertEqual(c["headers"]["Authorization"], "Bearer ks_live_x")
        self.assertEqual(c["headers"]["Idempotency-Key"], "o1")

    def test_errors_raise(self):
        f = Fake((401, {"statusCode": 401, "name": "restricted_api_key", "message": "only send"}))
        with self.assertRaises(KorSendError) as e:
            ks(f).domains.list()
        self.assertEqual((e.exception.status_code, e.exception.name), (401, "restricted_api_key"))
        f2 = Fake((401, {"error": "Invalid API key"}))
        with self.assertRaises(KorSendError) as e2:
            KorSendV1("k", base_url="https://api.test", transport=f2).send({"template_slug": "w", "recipient": "x@y.test"})
        self.assertEqual((e2.exception.name, e2.exception.message), ("unauthorized", "Invalid API key"))
        self.assertEqual(f2.calls[0]["headers"]["X-API-KEY"], "k")

    def test_retries(self):
        busy = (503, {"statusCode": 503, "name": "x", "message": "busy"})
        f = Fake(busy, (200, {"object": "list", "data": [], "has_more": False}))
        import kor_send._http as h
        h.time.sleep = lambda s: None
        ks(f).contacts.list()
        self.assertEqual(len(f.calls), 2)
        f2 = Fake(busy)
        with self.assertRaises(KorSendError):
            ks(f2).emails.send({"to": "a@b.test"})
        self.assertEqual(len(f2.calls), 1)

    def test_batch_header_and_pagination(self):
        f = Fake((200, {"data": []}))
        ks(f).emails.batch([{"to": "a@b.test"}], validation="permissive")
        self.assertEqual(f.calls[0]["headers"]["x-batch-validation"], "permissive")
        f2 = Fake((200, {"object": "list", "has_more": True, "data": [{"id": "c2"}]}), (200, {"object": "list", "has_more": False, "data": [{"id": "c1"}]}))
        self.assertEqual([c["id"] for c in ks(f2).contacts.list_all(segment_id="s1")], ["c2", "c1"])
        self.assertIn("after=c2", f2.calls[1]["url"])
        self.assertIn("segment_id=s1", f2.calls[0]["url"])

    def test_versions_and_extend(self):
        f = Fake()
        c = ks(f, "uuid")
        self.assertEqual((KorSend.api_version, c.key_type, c.v1.api_version), ("v2", "v1_app_key", "v1"))
        with self.assertRaises(ValueError):
            ks(f, "ks_live_x").v1
        c.extend("reports", lambda http: http)
        self.assertIs(c.reports, c.http)

    def test_account_switch(self):
        f = Fake((200, {"_id": "a1", "api_key": "a1-key"}), (200, {"id": "em"}))
        acc = KorSendAccount("jwt", base_url="https://api.test", transport=f)
        app = acc.switch_app("a1")
        self.assertEqual(acc.active_app_id, "a1")
        app.emails.send({"to": "x@y.test"})
        self.assertEqual(f.calls[1]["headers"]["Authorization"], "Bearer a1-key")

    def test_webhooks(self):
        secret = "whsec_MDEyMzQ1Njc4OWFiY2RlZg=="
        import time
        ts = int(time.time())
        body = '{"type":"email.sent"}'
        h = {"webhook-id": "e1", "webhook-timestamp": str(ts), "webhook-signature": sign_webhook(secret, "e1", ts, body)}
        self.assertEqual(verify_webhook(body, h, secret)["type"], "email.sent")
        with self.assertRaises(WebhookVerificationError):
            verify_webhook(body + " ", h, secret)


class SpecConformance(unittest.TestCase):
    """Every method in the shared spec exists and calls the right route."""
    def test_every_method(self):
        makers = {
            "v2": lambda f: ks(f), "v1": lambda f: KorSendV1("k", base_url="https://api.test", transport=f),
            "device": lambda f: KorSendDevice("d", base_url="https://api.test", transport=f),
            "account": lambda f: KorSendAccount("t", base_url="https://api.test", transport=f),
        }
        import re
        n = 0
        for key, client in SPEC["clients"].items():
            for r in client["resources"]:
                for m in r["methods"]:
                    f = Fake()
                    obj = makers[key](f)
                    target = getattr(obj, re.sub(r"(?<!^)(?=[A-Z])", "_", r["name"]).lower()) if r["name"] else obj
                    name = {"import": "import_contacts"}.get(m["name"], re.sub(r"(?<!^)(?=[A-Z])", "_", m["name"]).lower())
                    params = re.findall(r"\{(\w+)\}", m["path"])
                    args = [3 if p == "version" else f"p-{p}" for p in params]
                    if m.get("body") in ("object", "list"):
                        args.append([] if m["body"] == "list" else {})
                    out = getattr(target, name)(*args)
                    if m.get("paginate"):
                        list(out)
                    want = client["prefix"] + re.sub(r"\{(\w+)\}", lambda x: "3" if x.group(1) == "version" else f"p-{x.group(1)}", m["path"])
                    self.assertEqual(f.calls[0]["method"], m["http"], f"{key} {r['name']}.{m['name']}")
                    self.assertEqual(f.calls[0]["url"].split("?")[0], "https://api.test" + want, f"{key} {r['name']}.{m['name']}")
                    n += 1
        self.assertEqual(n, sum(len(r["methods"]) for c in SPEC["clients"].values() for r in c["resources"]))


if __name__ == "__main__":
    unittest.main()
