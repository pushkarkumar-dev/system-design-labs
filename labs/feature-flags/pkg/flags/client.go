package flags

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// Client is the part that sits in an app. It answers from a copy of the flags.
// So a question costs no call over the network, and when the server is down, the
// app goes on with the flags that it knows.
type Client struct {
	server string
	decide func(Flag, User) bool

	pause    time.Duration // between two tries to reach the server
	patience time.Duration // how long a line may be quiet

	mu   sync.RWMutex
	copy map[string]Flag
}

// NewClient makes a client without flags. It gets them with Poll or Listen.
// decide is Everybody (v0) or For (v1 and v2).
func NewClient(server string, decide func(Flag, User) bool) *Client {
	return &Client{server: server, decide: decide, pause: time.Second, patience: 45 * time.Second, copy: map[string]Flag{}}
}

// On says whether a user gets the feature. A flag that nobody knows is off.
func (c *Client) On(name string, user User) bool {
	flag, known := c.Flag(name)
	return known && c.decide(flag, user)
}

// Flag is what this client knows about a flag at the moment.
func (c *Client) Flag(name string) (flag Flag, known bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	flag, known = c.copy[name]
	return flag, known
}

// Refresh asks the server for all flags, once.
func (c *Client) Refresh(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	res, err := c.get(ctx, "/flags")
	if err != nil {
		return err
	}
	defer res.Body.Close()
	var all []Flag
	if err := json.NewDecoder(res.Body).Decode(&all); err != nil {
		return err
	}
	c.replace(all)
	return nil
}

// replace takes a new copy. A flag that is not in it is gone.
func (c *Client) replace(all []Flag) {
	next := make(map[string]Flag, len(all))
	for _, flag := range all {
		next[flag.Name] = flag
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.copy = next
}

// get asks the server, and makes an error of everything that is not a 200.
func (c *Client) get(ctx context.Context, path string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, "GET", c.server+path, nil)
	if err != nil {
		return nil, err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("the server says %s", res.Status)
	}
	return res, nil
}
