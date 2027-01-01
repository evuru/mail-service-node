//go:build live

// Live test against a running server: KOR_SEND_LIVE='<json>' go test -tags live -run Live ./...
package korsend

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"testing"
	"time"
)

func TestLive(t *testing.T) {
	var cfg struct{ BaseURL, Key, Email, Password string }
	var raw map[string]string
	if err := json.Unmarshal([]byte(os.Getenv("KOR_SEND_LIVE")), &raw); err != nil {
		t.Skip("set KOR_SEND_LIVE")
	}
	cfg.BaseURL, cfg.Key, cfg.Email, cfg.Password = raw["base_url"], raw["key"], raw["email"], raw["password"]
	ctx := context.Background()
	tag := fmt.Sprint(time.Now().UnixNano() % 1e6)
	must := func(r Result, err error) Result {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	ks, _ := New(cfg.Key, WithBaseURL(cfg.BaseURL), WithMaxRetries(0))
	p := map[string]any{"from": "receipts@acme.test", "to": "go-" + tag + "@example.com", "subject": "Hi", "text": "hi"}
	a := must(ks.Emails.Send(ctx, p, WithIdempotencyKey("go-"+tag)))
	b := must(ks.Emails.Send(ctx, p, WithIdempotencyKey("go-"+tag)))
	if a.String("id") != b.String("id") {
		t.Fatal("idempotency")
	}
	for i := 0; i < 30 && must(ks.Emails.Get(ctx, a.String("id"))).String("last_event") != "sent"; i++ {
		time.Sleep(300 * time.Millisecond)
	}
	if must(ks.Emails.Get(ctx, a.String("id"))).String("last_event") != "sent" {
		t.Fatal("not sent")
	}
	key := must(ks.ApiKeys.Create(ctx, map[string]any{"name": "go " + tag, "permission": "sending_access"}))
	sender, _ := New(key.String("token"), WithBaseURL(cfg.BaseURL), WithMaxRetries(0))
	must(sender.Emails.Send(ctx, p))
	if _, err := sender.Domains.List(ctx, nil); !IsName(err, "restricted_api_key") {
		t.Fatal(err)
	}
	must(ks.ApiKeys.Remove(ctx, key.String("id")))
	c := must(ks.Contacts.Create(ctx, map[string]any{"email": "go-" + tag + "@example.com", "first_name": "Go"}))
	if must(ks.Contacts.Get(ctx, c.String("email"))).String("first_name") != "Go" {
		t.Fatal("contact")
	}
	found := false
	for x, err := range ks.Contacts.ListAll(ctx, nil) {
		if err != nil {
			t.Fatal(err)
		}
		found = found || x["id"] == c.String("id")
	}
	if !found {
		t.Fatal("listAll")
	}
	must(ks.Contacts.Remove(ctx, c.String("id")))
	tpl := must(ks.Templates.Create(ctx, map[string]any{"name": "go " + tag, "subject": "S", "html": "<p>{{x}}</p>"}))
	must(ks.Templates.Publish(ctx, tpl.String("id"), nil))
	must(ks.Templates.Render(ctx, tpl.String("id"), map[string]any{"variables": map[string]any{"x": 42}}))
	must(ks.Templates.Remove(ctx, tpl.String("id")))
	v1, _ := ks.V1()
	must(v1.Send(ctx, map[string]any{"template_slug": "welcome", "recipient": "go1-" + tag + "@example.com", "data": map[string]any{"name": "Go"}}))
	acc, err := Login(ctx, cfg.Email, cfg.Password, WithBaseURL(cfg.BaseURL), WithMaxRetries(0))
	if err != nil {
		t.Fatal(err)
	}
	app := must(acc.Apps.Create(ctx, map[string]any{"app_name": "go " + tag}))
	client, err := acc.SwitchApp(ctx, app.String("_id"))
	if err != nil || acc.ActiveAppID() != app.String("_id") {
		t.Fatal(err)
	}
	must(client.Segments.Create(ctx, map[string]any{"name": "go seg"}))
	must(acc.Apps.Remove(ctx, app.String("_id")))
}
