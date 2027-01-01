package korsend

import (
	"context"
	"encoding/json"
	"io"
	"iter"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"
	"unicode"
)

type rec struct {
	method, path, query string
	header              http.Header
	body                string
}

func fake(t *testing.T, replies ...func(w http.ResponseWriter)) (*httptest.Server, *[]rec) {
	var calls []rec
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		calls = append(calls, rec{r.Method, r.URL.EscapedPath(), r.URL.RawQuery, r.Header.Clone(), string(b)})
		i := len(calls) - 1
		if i >= len(replies) {
			i = len(replies) - 1
		}
		if i < 0 {
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"object":"list","data":[],"has_more":false}`))
			return
		}
		replies[i](w)
	}))
	t.Cleanup(srv.Close)
	return srv, &calls
}

func jsonReply(status int, body string) func(http.ResponseWriter) {
	return func(w http.ResponseWriter) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Retry-After", "0")
		w.WriteHeader(status)
		w.Write([]byte(body))
	}
}

func TestSendAndErrors(t *testing.T) {
	srv, calls := fake(t, jsonReply(200, `{"id":"em_1"}`), jsonReply(401, `{"statusCode":401,"name":"restricted_api_key","message":"only send"}`))
	c, _ := New("ks_live_x", WithBaseURL(srv.URL))
	r, err := c.Emails.Send(context.Background(), map[string]any{"to": "a@b.test"}, WithIdempotencyKey("o1"))
	if err != nil || r.String("id") != "em_1" {
		t.Fatal(err, r)
	}
	got := (*calls)[0]
	if got.method != "POST" || got.path != "/v2/emails" || got.header.Get("Authorization") != "Bearer ks_live_x" || got.header.Get("Idempotency-Key") != "o1" {
		t.Fatalf("%+v", got)
	}
	_, err = c.Domains.List(context.Background(), nil)
	if !IsName(err, "restricted_api_key") || err.(*Error).StatusCode != 401 {
		t.Fatal(err)
	}
}

func TestRetriesAndV1Errors(t *testing.T) {
	srv, calls := fake(t, jsonReply(503, `{"statusCode":503,"name":"x","message":"busy"}`), jsonReply(200, `{"object":"list","data":[],"has_more":false}`))
	c, _ := New("k", WithBaseURL(srv.URL))
	if _, err := c.Contacts.List(context.Background(), Query{"limit": "5"}); err != nil || len(*calls) != 2 {
		t.Fatal(err, len(*calls))
	}
	srv2, calls2 := fake(t, jsonReply(503, `busy`))
	c2, _ := New("k", WithBaseURL(srv2.URL))
	if _, err := c2.Emails.Send(context.Background(), map[string]any{}); err == nil || len(*calls2) != 1 {
		t.Fatal("send without idempotency key must not retry")
	}
	srv3, calls3 := fake(t, jsonReply(401, `{"error":"Invalid API key"}`))
	v1, _ := NewV1("uuid", WithBaseURL(srv3.URL))
	_, err := v1.Send(context.Background(), map[string]any{"template_slug": "w"})
	if e := err.(*Error); e.Name != "unauthorized" || e.Message != "Invalid API key" || (*calls3)[0].header.Get("X-API-KEY") != "uuid" {
		t.Fatal(err)
	}
}

func TestPaginationAndBatchHeader(t *testing.T) {
	srv, calls := fake(t, jsonReply(200, `{"object":"list","has_more":true,"data":[{"id":"c2"}]}`), jsonReply(200, `{"object":"list","has_more":false,"data":[{"id":"c1"}]}`))
	c, _ := New("k", WithBaseURL(srv.URL))
	var ids []string
	for item, err := range c.Contacts.ListAll(context.Background(), Query{"segment_id": "s1"}) {
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, item["id"].(string))
	}
	if strings.Join(ids, ",") != "c2,c1" || !strings.Contains((*calls)[1].query, "after=c2") {
		t.Fatal(ids, (*calls)[1].query)
	}
	srv2, calls2 := fake(t, jsonReply(200, `{"data":[]}`))
	c2, _ := New("k", WithBaseURL(srv2.URL))
	c2.Emails.Batch(context.Background(), []any{}, WithBatchValidation("permissive"))
	if (*calls2)[0].header.Get("x-batch-validation") != "permissive" {
		t.Fatal("missing header")
	}
}

func TestVersionsAndSwitching(t *testing.T) {
	srv, calls := fake(t, jsonReply(200, `{"_id":"a1","api_key":"a1-key"}`), jsonReply(200, `{"id":"em"}`))
	c, _ := New("uuid", WithBaseURL(srv.URL))
	if c.APIVersion() != "v2" || c.KeyType() != "v1_app_key" {
		t.Fatal()
	}
	if _, err := c.V1(); err != nil {
		t.Fatal(err)
	}
	k2, _ := New("ks_live_x")
	if _, err := k2.V1(); err == nil {
		t.Fatal("v2 key must not make a v1 client")
	}
	acc, _ := NewAccount("jwt", WithBaseURL(srv.URL))
	app, err := acc.SwitchApp(context.Background(), "a1")
	if err != nil || acc.ActiveAppID() != "a1" || acc.App() != app {
		t.Fatal(err)
	}
	app.Emails.Send(context.Background(), map[string]any{})
	if (*calls)[1].header.Get("Authorization") != "Bearer a1-key" {
		t.Fatal((*calls)[1].header)
	}
}

func TestWebhook(t *testing.T) {
	secret := "whsec_MDEyMzQ1Njc4OWFiY2RlZg=="
	body := `{"type":"email.sent"}`
	ts := time.Now().Unix()
	h := http.Header{}
	h.Set("webhook-id", "e1")
	h.Set("webhook-timestamp", strconvI(ts))
	h.Set("webhook-signature", SignWebhook(secret, "e1", ts, body))
	var ev struct{ Type string }
	if err := VerifyWebhook([]byte(body), h, secret, &ev); err != nil || ev.Type != "email.sent" {
		t.Fatal(err)
	}
	if VerifyWebhook([]byte(body+" "), h, secret, nil) == nil {
		t.Fatal("tampered body accepted")
	}
}

func strconvI(i int64) string { b, _ := json.Marshal(i); return string(b) }

// Every method in the shared spec exists on the matching Go service and calls the right route.
func TestSpecConformance(t *testing.T) {
	raw, err := os.ReadFile("../spec/kor-send.sdk.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Clients map[string]struct {
			Prefix    string `json:"prefix"`
			Resources []struct {
				Name    string `json:"name"`
				Methods []struct {
					Name, HTTP, Path string
					Body             any  `json:"body"`
					Query            bool `json:"query"`
					Paginate         bool `json:"paginate"`
				} `json:"methods"`
			} `json:"resources"`
		} `json:"clients"`
	}
	json.Unmarshal(raw, &spec)
	pascal := func(s string) string { r := []rune(s); r[0] = unicode.ToUpper(r[0]); return string(r) }
	param := regexp.MustCompile(`\{(\w+)\}`)
	n := 0
	for key, cl := range spec.Clients {
		for _, r := range cl.Resources {
			for _, m := range r.Methods {
				srv, calls := fake(t)
				var root reflect.Value
				switch key {
				case "v2":
					c, _ := New("k", WithBaseURL(srv.URL))
					root = reflect.ValueOf(c)
				case "v1":
					c, _ := NewV1("k", WithBaseURL(srv.URL))
					root = reflect.ValueOf(c)
				case "device":
					c, _ := NewDevice("d", WithBaseURL(srv.URL))
					root = reflect.ValueOf(c)
				case "account":
					c, _ := NewAccount("t", WithBaseURL(srv.URL))
					root = reflect.ValueOf(c)
				}
				target := root
				if r.Name != "" {
					target = root.Elem().FieldByName(pascal(r.Name))
				}
				fn := target.MethodByName(pascal(m.Name))
				if !fn.IsValid() {
					t.Fatalf("%s %s.%s missing", key, r.Name, m.Name)
				}
				args := []reflect.Value{reflect.ValueOf(context.Background())}
				for _, p := range param.FindAllStringSubmatch(m.Path, -1) {
					if p[1] == "version" {
						args = append(args, reflect.ValueOf(3))
					} else {
						args = append(args, reflect.ValueOf("p-"+p[1]))
					}
				}
				if m.Body != nil {
					args = append(args, reflect.ValueOf(map[string]any{}))
				}
				if m.Query {
					args = append(args, reflect.ValueOf(Query{}))
				}
				out := fn.Call(args)
				if m.Paginate {
					seq := out[0].Interface().(iter.Seq2[map[string]any, error])
					seq(func(map[string]any, error) bool { return true })
				}
				want := cl.Prefix + param.ReplaceAllStringFunc(m.Path, func(s string) string {
					if s == "{version}" {
						return "3"
					}
					return "p-" + s[1:len(s)-1]
				})
				if len(*calls) == 0 || (*calls)[0].method != m.HTTP || (*calls)[0].path != want {
					t.Fatalf("%s %s.%s: got %+v want %s %s", key, r.Name, m.Name, *calls, m.HTTP, want)
				}
				n++
			}
		}
	}
	if n != 161 {
		t.Fatalf("checked %d methods", n)
	}
}
