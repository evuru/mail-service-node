package korsend

import (
	"context"
	"errors"
	"os"
	"strings"
)

type clientExtras struct {
	key       string
	activeID  string
	activeApp *Client
}

// New makes an API v2 client. Pass a v2 key (ks_live_…) or an app's v1 key; an empty key reads KOR_SEND_API_KEY.
// Errors are returned as *Error. A sending_access key can only call Emails.Send/Batch and Messages.Send/Batch.
func New(apiKey string, opts ...Option) (*Client, error) {
	if apiKey == "" {
		apiKey = os.Getenv("KOR_SEND_API_KEY")
	}
	if apiKey == "" {
		return nil, errors.New("kor send: missing API key (pass it or set KOR_SEND_API_KEY)")
	}
	c := &Client{}
	c.init(newHTTP("/"+CurrentAPIVersion, "bearer", apiKey, opts))
	c.key = apiKey
	return c, nil
}

// APIVersion is the API version this client talks to.
func (c *Client) APIVersion() string { return CurrentAPIVersion }

// KeyType is "v2_key" for ks_live_ keys and "v1_app_key" for an app's v1 key.
func (c *Client) KeyType() string {
	if strings.HasPrefix(c.key, "ks_live_") {
		return "v2_key"
	}
	return "v1_app_key"
}

// V1 returns the frozen v1 client with the same key and options (v1 accepts the app's v1 key only).
func (c *Client) V1() (*V1Client, error) {
	if c.KeyType() == "v2_key" {
		return nil, errors.New("kor send: v1 only accepts an app's v1 key; use NewV1(appKey)")
	}
	return NewV1(c.key, c.h.options...)
}

// NewV1 makes a client for API v1, which is frozen and never changes. Uses the app's v1 key (X-API-KEY).
func NewV1(appKey string, opts ...Option) (*V1Client, error) {
	if appKey == "" {
		return nil, errors.New("kor send: missing v1 app key")
	}
	c := &V1Client{}
	c.init(newHTTP("/v1", "x-api-key", appKey, opts))
	return c, nil
}

// NewDevice makes the phone side of the SMS gateway, with the token from Devices.Create.
func NewDevice(deviceToken string, opts ...Option) (*DeviceClient, error) {
	if deviceToken == "" {
		return nil, errors.New("kor send: missing device token")
	}
	c := &DeviceClient{}
	c.init(newHTTP("/v2/device", "device", deviceToken, opts))
	return c, nil
}

// NewAccount makes the dashboard-side client with a session token (see Login).
func NewAccount(sessionToken string, opts ...Option) (*AccountClient, error) {
	if sessionToken == "" {
		return nil, errors.New("kor send: missing session token")
	}
	c := &AccountClient{}
	c.init(newHTTP("/v1", "bearer", sessionToken, opts))
	c.key = sessionToken
	return c, nil
}

// Login signs in with email and password and returns an account client.
func Login(ctx context.Context, email, password string, opts ...Option) (*AccountClient, error) {
	h := newHTTP("/v1", "none", "", opts)
	r, err := h.do(ctx, "POST", "/auth/login", nil, map[string]string{"email": email, "password": password}, nil)
	if err != nil {
		return nil, err
	}
	return NewAccount(r.String("token"), opts...)
}

// Token is the session token.
func (a *AccountClient) Token() string { return a.key }

// SwitchApp makes an app active and returns a v2 client for it (you must be a member).
func (a *AccountClient) SwitchApp(ctx context.Context, appID string) (*Client, error) {
	r, err := a.Apps.Get(ctx, appID)
	if err != nil {
		return nil, err
	}
	key := r.String("api_key")
	if key == "" {
		return nil, &Error{StatusCode: 403, Name: "forbidden", Message: "This app's key is not available to your account."}
	}
	c, err := New(key, a.h.options...)
	if err != nil {
		return nil, err
	}
	a.activeID, a.activeApp = appID, c
	return c, nil
}

// ActiveAppID is the active app's id, or "".
func (a *AccountClient) ActiveAppID() string { return a.activeID }

// App is the client for the active app, or nil before SwitchApp.
func (a *AccountClient) App() *Client { return a.activeApp }
