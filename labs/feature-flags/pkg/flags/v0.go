package flags

import (
	"context"
	"log"
	"time"
)

// Everybody is version 0: the flag is on for everybody, or for nobody.
//
// The code of a new checkout can be in all apps before anybody sees it. But
// when it is switched on, everybody finds its mistakes at the same time.
func Everybody(flag Flag, _ User) bool {
	return flag.On
}

// Poll asks the server for all flags, again and again. A change arrives with
// the next question: up to one round later, and at another time in every app.
func (c *Client) Poll(ctx context.Context, every time.Duration) {
	for {
		if err := c.Refresh(ctx); err != nil && ctx.Err() == nil {
			log.Printf("the flags stay as they were: %v", err)
		}
		select {
		case <-time.After(every):
		case <-ctx.Done():
			return
		}
	}
}
