// Package korsend is the Kor Send SDK for Go: email, SMS, WhatsApp and Telegram
// through the Kor Send API. Standard library only.
//
// The module's major version follows the API's: v2 of this module talks to API v2
// (New) and carries the frozen v1 client (NewV1).
package korsend

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"iter"
	"math/rand/v2"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	SDKVersion        = "2.0.0-beta.1"
	CurrentAPIVersion = "v2"
	DefaultBaseURL    = "https://send.kornekt.com"
)

// Query holds list filters and cursors: limit, after, before, channel and so on.
type Query map[string]string

// Result is a raw JSON response. Decode it into your own type, or use Map, List or String.
type Result json.RawMessage

// Decode unmarshals the response into v.
func (r Result) Decode(v any) error { return json.Unmarshal(r, v) }

// Map returns an object response as a map (nil if it is not an object).
func (r Result) Map() map[string]any { var m map[string]any; _ = json.Unmarshal(r, &m); return m }

// List returns an array response (nil if it is not an array).
func (r Result) List() []any { var l []any; _ = json.Unmarshal(r, &l); return l }

// String returns a string field of an object response.
func (r Result) String(field string) string { s, _ := r.Map()[field].(string); return s }

// Error is an API error. Name is machine-readable, such as validation_error or restricted_api_key.
type Error struct {
	StatusCode int
	Name       string
	Message    string
	Details    map[string]any
}

func (e *Error) Error() string {
	if e.StatusCode == 0 {
		return fmt.Sprintf("kor send: %s: %s", e.Name, e.Message)
	}
	return fmt.Sprintf("kor send: %d %s: %s", e.StatusCode, e.Name, e.Message)
}

// IsName reports whether err is a Kor Send error with this name.
func IsName(err error, name string) bool {
	var e *Error
	return errors.As(err, &e) && e.Name == name
}

var statusNames = map[int]string{400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 409: "conflict",
	413: "payload_too_large", 422: "validation_error", 429: "rate_limit_exceeded", 500: "internal_server_error",
	502: "bad_gateway", 503: "service_unavailable", 504: "gateway_timeout"}

func errorFrom(status int, body []byte) *Error {
	name := statusNames[status]
	if name == "" {
		name = "api_error"
		if status >= 500 {
			name = "internal_server_error"
		}
	}
	var m map[string]any
	if json.Unmarshal(body, &m) == nil {
		if n, ok := m["name"].(string); ok {
			if msg, ok := m["message"].(string); ok {
				delete(m, "statusCode")
				delete(m, "name")
				delete(m, "message")
				return &Error{status, n, msg, m}
			}
		}
		if msg, ok := m["error"].(string); ok {
			delete(m, "error")
			return &Error{status, name, msg, m}
		}
	}
	text := strings.TrimSpace(string(body))
	if text == "" {
		text = fmt.Sprintf("Request failed with status %d", status)
	}
	if len(text) > 500 {
		text = text[:500]
	}
	return &Error{StatusCode: status, Name: name, Message: text}
}

// Option configures a client.
type Option func(*httpClient)

// WithBaseURL sets the API host (without /v2). Default: KOR_SEND_BASE_URL or https://send.kornekt.com.
func WithBaseURL(u string) Option {
	return func(h *httpClient) { h.baseURL = strings.TrimRight(u, "/") }
}

// WithHTTPClient uses your own *http.Client (timeouts, proxies, transports).
func WithHTTPClient(c *http.Client) Option { return func(h *httpClient) { h.client = c } }

// WithMaxRetries sets retries for network errors, 429 and 5xx (reads, deletes and idempotent sends only). Default 2.
func WithMaxRetries(n int) Option { return func(h *httpClient) { h.maxRetries = n } }

// WithTimeout sets the per-request timeout. Default 30 s.
func WithTimeout(d time.Duration) Option {
	return func(h *httpClient) { h.client = &http.Client{Timeout: d} }
}

// CallOption changes one call.
type CallOption func(*callOpts)

type callOpts struct {
	idempotencyKey string
	headers        map[string]string
}

// WithIdempotencyKey sends Idempotency-Key, so a retried send is never sent twice.
func WithIdempotencyKey(k string) CallOption { return func(o *callOpts) { o.idempotencyKey = k } }

// WithHeader adds a header to one call.
func WithHeader(k, v string) CallOption {
	return func(o *callOpts) {
		if o.headers == nil {
			o.headers = map[string]string{}
		}
		o.headers[k] = v
	}
}

// WithBatchValidation sets x-batch-validation: "strict" (default) or "permissive".
func WithBatchValidation(mode string) CallOption { return WithHeader("x-batch-validation", mode) }

type httpClient struct {
	baseURL    string
	prefix     string
	authKind   string
	token      string
	client     *http.Client
	maxRetries int
	options    []Option
}

func newHTTP(prefix, authKind, token string, opts []Option) *httpClient {
	base := os.Getenv("KOR_SEND_BASE_URL")
	if base == "" {
		base = DefaultBaseURL
	}
	h := &httpClient{baseURL: strings.TrimRight(base, "/"), prefix: prefix, authKind: authKind, token: token,
		client: &http.Client{Timeout: 30 * time.Second}, maxRetries: 2, options: opts}
	for _, o := range opts {
		o(h)
	}
	return h
}

func orEmpty(p any) any {
	if p == nil {
		return map[string]any{}
	}
	return p
}

var retryStatus = map[int]bool{408: true, 409: true, 425: true, 429: true, 500: true, 502: true, 503: true, 504: true}

func (h *httpClient) do(ctx context.Context, method, path string, query Query, body any, opts []CallOption) (Result, error) {
	co := callOpts{}
	for _, o := range opts {
		o(&co)
	}
	u := h.baseURL + h.prefix + path
	if len(query) > 0 {
		q := url.Values{}
		for k, v := range query {
			if v != "" {
				q.Set(k, v)
			}
		}
		if enc := q.Encode(); enc != "" {
			u += "?" + enc
		}
	}
	var payload []byte
	if body != nil {
		var err error
		if payload, err = json.Marshal(body); err != nil {
			return nil, err
		}
	}
	canRetry := method == "GET" || method == "DELETE" || method == "PUT" || co.idempotencyKey != ""
	retries := 0
	if canRetry {
		retries = h.maxRetries
	}
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, method, u, bytes.NewReader(payload))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", "kor-send-go/"+SDKVersion)
		switch h.authKind {
		case "bearer":
			req.Header.Set("Authorization", "Bearer "+h.token)
		case "x-api-key":
			req.Header.Set("X-API-KEY", h.token)
		case "device":
			req.Header.Set("Authorization", "Device "+h.token)
		}
		if payload != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if co.idempotencyKey != "" {
			req.Header.Set("Idempotency-Key", co.idempotencyKey)
		}
		for k, v := range co.headers {
			req.Header.Set(k, v)
		}
		res, err := h.client.Do(req)
		if err != nil {
			if ctx.Err() != nil {
				return nil, &Error{Name: "aborted", Message: ctx.Err().Error()}
			}
			if attempt < retries {
				sleep(ctx, backoff(attempt))
				continue
			}
			return nil, &Error{Name: "network_error", Message: err.Error()}
		}
		raw, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode >= 200 && res.StatusCode < 300 {
			if len(raw) == 0 {
				raw = []byte("null")
			}
			return Result(raw), nil
		}
		e := errorFrom(res.StatusCode, raw)
		retryable := retryStatus[res.StatusCode] && (res.StatusCode != 409 || e.Name == "concurrent_idempotent_requests")
		if retryable && attempt < retries {
			d := backoff(attempt)
			if s, err := strconv.ParseFloat(res.Header.Get("Retry-After"), 64); err == nil {
				d = time.Duration(min(s, 60) * float64(time.Second))
			}
			sleep(ctx, d)
			continue
		}
		return nil, e
	}
}

func (h *httpClient) paginate(ctx context.Context, path string, query Query, cursor string, opts []CallOption) iter.Seq2[map[string]any, error] {
	return func(yield func(map[string]any, error) bool) {
		q := Query{"limit": "100"}
		for k, v := range query {
			q[k] = v
		}
		for {
			r, err := h.do(ctx, "GET", path, q, nil, opts)
			if err != nil {
				yield(nil, err)
				return
			}
			var page struct {
				Data    []map[string]any `json:"data"`
				HasMore bool             `json:"has_more"`
			}
			if err := r.Decode(&page); err != nil {
				yield(nil, err)
				return
			}
			for _, item := range page.Data {
				if !yield(item, nil) {
					return
				}
			}
			if !page.HasMore || len(page.Data) == 0 {
				return
			}
			last, _ := page.Data[len(page.Data)-1][cursor].(string)
			if last == "" {
				return
			}
			q["after"] = last
		}
	}
}

func backoff(attempt int) time.Duration {
	d := min(8*time.Second, time.Duration(500*(1<<attempt))*time.Millisecond)
	return time.Duration(float64(d) * (0.75 + rand.Float64()*0.5))
}

func sleep(ctx context.Context, d time.Duration) {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
	case <-ctx.Done():
	}
}
