# Kor Send SDKs

Official SDKs for the Kor Send API (email, SMS, WhatsApp and Telegram) by Kornekt.
Everything you can do on the dashboard for an app, you can do from code, with the same
access controls.

| Language | Folder | Package | Tests |
| --- | --- | --- | --- |
| Node.js / TypeScript | [node](node) | `@kornekt/send` | 158 unit, 16 end-to-end against the real server |
| Python | [python](python) | `kor-send` | 8 unit (incl. every route), live test |
| Go | [go](go) | `github.com/evuru/mail-service-node/sdks/go/v2` | 6 unit (incl. every route), live test |
| PHP | [php](php) | `kornekt/send` | 177 checks (incl. every route), live test |

None of them has a runtime dependency: each uses its language's own HTTP library.

## Getting just the SDK

The SDKs live in this repo so they share one route list and are tested against the server
code in the same pull request. People who use them never download the repo: they install
only their language's package.

| Language | Install |
| --- | --- |
| Node | `npm install @kornekt/send` once it is published (to npm or GitHub Packages) |
| Python | `pip install "git+https://github.com/evuru/mail-service-node#subdirectory=sdks/python"`, or `pip install kor-send` once published |
| Go | `go get github.com/evuru/mail-service-node/sdks/go/v2` (Go fetches only this module; releases are tagged `sdks/go/v2.x.y`) |
| PHP | `composer require kornekt/send` once published to Packagist |

## One list of routes

[`spec/kor-send.sdk.json`](spec/kor-send.sdk.json) lists every call (161 of them). The Python,
Go and PHP resource code is generated from it by `python3 tools/generate.py`; the Node client
is written by hand and a test checks it against the same list. To add a route: add it to the
spec, run the generator, add it to Node, run the tests. [docs/COVERAGE.md](docs/COVERAGE.md)
shows every call and its name in each language.

## App controls

- **API keys** (`apiKeys`): `full_access` keys can use everything; `sending_access` keys can only
  send (`emails.send`, `emails.batch`, `messages.send`, `messages.batch`) and can be locked to one domain.
  A call a key may not make comes back as `restricted_api_key`.
- **Members** (`KorSendAccount`): owner, editor and viewer roles, or read, write, delete and manage
  permissions one by one, per app.
- **Switching apps** (`account.switchApp(appId)`): returns a client for that app and makes it the
  active one (`account.app`).

## Versions

See [VERSIONING.md](VERSIONING.md). In short: SDK 2.x talks to API v2, and carries a frozen
client for API v1.

## Tests

```bash
node:   cd node && npm test            # unit + every route in the spec
        MONGO_URL=mongodb://127.0.0.1/korsend_sdk npm run test:e2e   # needs npm ci in ../../server
python: python3 -m unittest discover -s python/tests
go:     cd go && go test ./...
php:    php php/tests/run.php
live:   tools/live-server.ts starts the real server; tools/live/* and go/live_test.go run against it
```
