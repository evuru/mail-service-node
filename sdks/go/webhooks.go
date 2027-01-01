package korsend

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// SignWebhook signs a payload the way Kor Send does (Standard Webhooks).
func SignWebhook(secret, id string, timestamp int64, payload string) string {
	key, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(secret, "whsec_"))
	m := hmac.New(sha256.New, key)
	fmt.Fprintf(m, "%s.%d.%s", id, timestamp, payload)
	return "v1," + base64.StdEncoding.EncodeToString(m.Sum(nil))
}

// ErrWebhookSignature is returned when a delivery's signature or timestamp is wrong.
var ErrWebhookSignature = errors.New("kor send: webhook signature does not match or is too old")

// VerifyWebhook checks a delivery's webhook-id, webhook-timestamp and webhook-signature headers against
// the raw body, and decodes the event into out (may be nil). Tolerance is 5 minutes.
func VerifyWebhook(payload []byte, headers http.Header, secret string, out any) error {
	id, ts, sigs := headers.Get("webhook-id"), headers.Get("webhook-timestamp"), headers.Get("webhook-signature")
	t, err := strconv.ParseInt(ts, 10, 64)
	if id == "" || sigs == "" || err != nil {
		return ErrWebhookSignature
	}
	if d := time.Now().Unix() - t; d > 300 || d < -300 {
		return ErrWebhookSignature
	}
	want := []byte(SignWebhook(secret, id, t, string(payload)))
	for _, s := range strings.Split(sigs, " ") {
		if hmac.Equal([]byte(s), want) {
			if out != nil {
				return json.Unmarshal(payload, out)
			}
			return nil
		}
	}
	return ErrWebhookSignature
}
