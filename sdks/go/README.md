# Kor Send for Go

```go
ks, _ := korsend.New("ks_live_...") // or "" to read KOR_SEND_API_KEY
r, err := ks.Emails.Send(ctx, map[string]any{
	"from": "Acme <hello@acme.com>", "to": "ada@example.com", "subject": "Welcome", "html": "<p>Hi</p>",
}, korsend.WithIdempotencyKey("welcome-ada"))
if korsend.IsName(err, "validation_error") { /* ... */ }
fmt.Println(r.String("id"))

for c, err := range ks.Contacts.ListAll(ctx, nil) { /* ... */ }
```

Go 1.23+, standard library only. Responses are `korsend.Result` (raw JSON: `Decode`, `Map`,
`String`). Errors are `*korsend.Error`. `ks.V1()` is the frozen v1 client, `korsend.Login` and
`acc.SwitchApp` switch apps, `korsend.VerifyWebhook` checks signatures. Every call is listed in
../docs/COVERAGE.md.
