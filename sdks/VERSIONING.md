# Versions

There are two version numbers, and they line up on purpose.

| | What it is | Now |
| --- | --- | --- |
| API version | The path prefix: `/v1`, `/v2` | v1 (frozen), v2 (current) |
| SDK version | The package version (semver) | 2.0.0-beta.1 |

**The SDK's major version is the API version it talks to.** Any 2.x SDK talks to API v2.
A 3.x SDK will talk to API v3. So `npm install @kornekt/send@2` can never move you to a
new API by surprise.

## Inside one SDK

| Client | API | Auth | Changes? |
| --- | --- | --- | --- |
| `KorSend` | v2 | `Authorization: Bearer <key>` (v2 `ks_live_` key or the app's v1 key) | Gains methods in minor releases; never breaks in 2.x |
| `korSend.v1` / `KorSendV1` | v1 | `X-API-KEY: <app v1 key>` | Never. v1 is frozen, so this client is too |
| `KorSendAccount` | dashboard routes under /v1 | session token from `login` | Follows the dashboard |
| `KorSendDevice` | /v2/device | `Authorization: Device <token>` | With v2 |

Every client exposes its version: `KorSend.apiVersion === 'v2'`, `korSend.v1.apiVersion === 'v1'`
(`api_version` in Python, `APIVersion()` in Go, `KorSend::API_VERSION` in PHP).

## Moving from v1 to v2

1. Keep your v1 key. It works on v2 with full access, so `new KorSend(v1Key)` works today.
2. Move calls one at a time: `ks.v1.send({ template_slug, recipient, data })` becomes
   `ks.emails.send({ to: recipient, template: { id: template_slug, variables: data } })`.
3. Create scoped v2 keys (`ks.apiKeys.create`) and give each service the smallest key it needs:
   `sending_access` for anything that only sends, locked to one domain if you like.

## Template versions

Templates have their own versions, separate from the API's: `templates.update` edits the
draft, `templates.publish` saves it as the next version and makes it live, `templates.versions`
lists them, and a send can pin one with `template: { id, version }`.

## Release rules

- Patch (2.0.x): fixes only.
- Minor (2.x.0): new methods and new optional fields, when the API adds routes.
- Major (3.0.0): only for a new API version. The old major keeps getting fixes.
- Every language SDK ships the same version number on the same day.
