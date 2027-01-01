"""Live test of the Python SDK against a running server. Usage: python3 -I live.py '<json from live-server.ts>'"""
import json, os, sys, time, uuid
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../python"))
from kor_send import KorSend, KorSendAccount, KorSendError

cfg = json.loads(sys.argv[1]); base = cfg["base_url"]; tag = uuid.uuid4().hex[:6]
ks = KorSend(cfg["key"], base_url=base, max_retries=0)
p = {"from": "receipts@acme.test", "to": f"py-{tag}@example.com", "subject": "Hi", "text": "hi"}
a = ks.emails.send(p, idempotency_key=f"py-{tag}"); b = ks.emails.send(p, idempotency_key=f"py-{tag}")
assert a["id"] == b["id"]
for _ in range(30):
    if ks.emails.get(a["id"])["last_event"] == "sent": break
    time.sleep(0.3)
assert ks.emails.get(a["id"])["last_event"] == "sent"
key = ks.api_keys.create({"name": f"py {tag}", "permission": "sending_access"})
sender = KorSend(key["token"], base_url=base, max_retries=0)
sender.emails.send(p)
try:
    sender.domains.list(); raise SystemExit("restricted key listed domains")
except KorSendError as e:
    assert e.name == "restricted_api_key"
ks.api_keys.remove(key["id"])
c = ks.contacts.create({"email": f"py-{tag}@example.com", "first_name": "Py"})
assert ks.contacts.get(c["email"])["first_name"] == "Py"
assert any(x["id"] == c["id"] for x in ks.contacts.list_all())
ks.contacts.remove(c["id"])
t = ks.templates.create({"name": f"py {tag}", "subject": "S {{x}}", "html": "<p>{{x}}</p>"})
ks.templates.publish(t["id"], {"note": "v1"})
assert "42" in ks.templates.render(t["id"], {"variables": {"x": 42}})["html"]
ks.templates.remove(t["id"])
ks.v1.send({"template_slug": "welcome", "recipient": f"py1-{tag}@example.com", "data": {"name": "Py"}})
acc = KorSendAccount.login(cfg["email"], cfg["password"], base_url=base, max_retries=0)
app = acc.apps.create({"app_name": f"py {tag}"})
client = acc.switch_app(app["_id"])
assert acc.active_app_id == app["_id"]
client.segments.create({"name": "py seg"})
acc.apps.remove(app["_id"])
print("python live: ok")
