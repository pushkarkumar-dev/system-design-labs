package flags

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"math/rand/v2"
	"strings"
	"time"
)

// Version 2: the server tells every app about a change at the moment when it
// happens. An app keeps a line open for that.

// waiting is how many changes a line can hold for an app that is slow.
const waiting = 16

// Watch opens a line: all flags as they are now, and then every change. Both
// happen under one lock, so no change can fall between them.
func (s *Store) Watch() (now []Flag, line chan Change) {
	s.mu.Lock()
	defer s.mu.Unlock()
	line = make(chan Change, waiting)
	s.lines[line] = true
	return sorted(s.flags), line
}

// tell sends a change to every app. An app that is too slow loses its line. It
// will call again, and then it gets all flags. If we only left out the change,
// the app would never hear of it.
func (s *Store) tell(change Change) {
	for line := range s.lines {
		select {
		case line <- change:
		default:
			s.hangUp(line)
		}
	}
}

func (s *Store) hangUp(line chan Change) {
	if s.lines[line] {
		delete(s.lines, line)
		close(line)
	}
}

// Leave ends a line that Watch has opened.
func (s *Store) Leave(line chan Change) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.hangUp(line)
}

// Listen keeps a line to the server open until ctx ends. When the line breaks,
// it calls again.
func (c *Client) Listen(ctx context.Context) {
	for ctx.Err() == nil {
		if err := c.hear(ctx); ctx.Err() == nil {
			log.Printf("the line to the flags is gone, calling again: %v", err)
		}
		// after a restart of the server, not all apps call in the same second
		pause := c.pause/2 + rand.N(c.pause)
		select {
		case <-time.After(pause):
		case <-ctx.Done():
		}
	}
}

// hear takes messages until the line breaks. The first message has all flags.
func (c *Client) hear(ctx context.Context) error {
	// the server sends something every 15 seconds. When it is quiet for longer,
	// the line is dead, even if nobody has told us.
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	quiet := time.AfterFunc(c.patience, cancel)
	defer quiet.Stop()

	res, err := c.get(ctx, "/flags/stream")
	if err != nil {
		return err
	}
	defer res.Body.Close()

	lines := bufio.NewScanner(res.Body)
	lines.Buffer(nil, 16<<20)
	event := ""
	for lines.Scan() {
		quiet.Reset(c.patience)
		if name, ok := strings.CutPrefix(lines.Text(), "event: "); ok {
			event = name
		}
		if data, ok := strings.CutPrefix(lines.Text(), "data: "); ok {
			if err := c.take(event, []byte(data)); err != nil {
				return err
			}
		}
	}
	if lines.Err() != nil {
		return lines.Err()
	}
	return fmt.Errorf("the server hung up")
}

func (c *Client) take(event string, data []byte) error {
	switch event {
	case "all":
		var all []Flag
		if err := json.Unmarshal(data, &all); err != nil {
			return err
		}
		c.replace(all)
	case "change":
		var change Change
		if err := json.Unmarshal(data, &change); err != nil {
			return err
		}
		c.mu.Lock()
		defer c.mu.Unlock()
		apply(c.copy, change)
	}
	return nil
}
