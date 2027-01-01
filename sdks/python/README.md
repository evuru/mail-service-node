# kor-send (Python)

```python
from kor_send import KorSend, KorSendError

ks = KorSend("ks_live_...")            # or set KOR_SEND_API_KEY
try:
    ks.emails.send({"from": "Acme <hello@acme.com>", "to": "ada@example.com",
                    "subject": "Welcome", "html": "<p>Hi</p>"}, idempotency_key="welcome-ada")
except KorSendError as e:
    print(e.status_code, e.name, e.message)

for contact in ks.contacts.list_all():
    print(contact["email"])
```

Python 3.9+, standard library only. Every call in ../docs/COVERAGE.md is here in snake_case
(`ks.api_keys`, `ks.contact_properties`, `ks.contacts.import_contacts`). `ks.v1` is the frozen v1
client; `KorSendAccount.login(email, password).switch_app(app_id)` switches apps;
`verify_webhook(body, headers, secret)` checks webhook signatures.
