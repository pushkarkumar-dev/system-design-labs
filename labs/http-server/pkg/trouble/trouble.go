package trouble

import (
	"fmt"
	"io"
	"net"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v3"
)

// Times are the times of a world. The tests have a clock that costs nothing and
// use the real ones. The demo uses shorter ones.
type Times struct {
	Way      time.Duration // from the client to the server
	Work     time.Duration // to make a picture
	Limits   v3.Limits
	Slow     time.Duration // a slow sender sends one header, then waits this long
	Patience time.Duration // how long we look on when no answer comes
}

var Real = Times{
	Way:      25 * time.Millisecond,
	Work:     100 * time.Millisecond,
	Limits:   v3.Default,
	Slow:     4 * time.Second,
	Patience: 10 * time.Minute,
}

// Version is one position of the switch. Stop is nil when the version has none.
type Version struct {
	Name string
	New  func(http1.Handler, v3.Limits) (serve func(net.Conn), stop func())
}

var Versions = []Version{
	{"v0", func(h http1.Handler, _ v3.Limits) (func(net.Conn), func()) { return (&v0.Server{Handle: h}).Serve, nil }},
	{"v1", func(h http1.Handler, _ v3.Limits) (func(net.Conn), func()) { return (&v1.Server{Handle: h}).Serve, nil }},
	{"v2", func(h http1.Handler, _ v3.Limits) (func(net.Conn), func()) {
		s := v2.New(h)
		return s.Serve, s.Stop
	}},
	{"v3", func(h http1.Handler, l v3.Limits) (func(net.Conn), func()) {
		s := v3.New(h, l)
		return s.Serve, s.Stop
	}},
}

// Event is something that happens to a server. It says what came of it.
type Event struct {
	Name string
	Try  func(Version, Times) string
}

var Events = []Event{
	{"a page with ten pictures", TenPictures},
	{"twenty slow senders on twenty places, then a normal client", SlowSenders},
	{"a body of 4 exabytes, it says", HugeBody},
	{"one request with two lengths", TwoLengths},
	{"an upload in chunks, without a length", Chunks},
	{"the server has to stop while somebody waits for a picture", Stop},
}

const places = 20

// TenPictures sends all its questions at once. v0 answers one for each
// connection, so there it has to open ten.
func TenPictures(v Version, t Times) string {
	shop := &list.List{Work: t.Work}
	serve, _ := v.New(shop.Handle, t.Limits)
	w := NewWorld(t.Way, places, serve)
	defer w.Kill()

	begin := time.Now()
	atOnce := 10
	if v.Name == "v0" {
		atOnce = 1
	}
	connections := 0
	for next := 1; next <= 10; connections++ {
		c := w.Dial()
		for i := range atOnce {
			c.Get(fmt.Sprintf("/picture/%d", next+i))
		}
		for range atOnce {
			if got := c.Answer(); got != fmt.Sprintf("200 picture %d", next) {
				return fmt.Sprintf("picture %d: %s", next, got)
			}
			next++
		}
		c.Close()
	}
	return fmt.Sprintf("%d connections, %v", connections, time.Since(begin).Round(10*time.Millisecond))
}

// SlowSenders never finish their headers. Each of them holds a place.
func SlowSenders(v Version, t Times) string {
	serve, _ := v.New((&list.List{}).Handle, t.Limits)
	w := NewWorld(t.Way, places, serve)
	defer w.Kill()

	for range places {
		go func() {
			c := w.Dial()
			go io.Copy(io.Discard, c.Conn) // takes the 408, so that the server can hang up
			err := c.Send("GET /list HTTP/1.1\r\nHost: shop\r\n")
			for err == nil {
				time.Sleep(t.Slow)
				err = c.Send("x: y\r\n")
			}
		}()
	}
	time.Sleep(10 * w.Way) // now all the places are taken

	begin := time.Now()
	c := w.Dial()
	defer c.Close()
	c.Get("/list")
	c.Wait(t.Patience)
	answer := c.Answer()
	return fmt.Sprintf("%s after %v", strings.TrimSpace(answer), time.Since(begin).Round(100*time.Millisecond))
}

func HugeBody(v Version, t Times) string {
	shop := &list.List{Work: t.Work}
	serve, _ := v.New(shop.Handle, t.Limits)
	w := NewWorld(t.Way, places, serve)
	defer w.Kill()

	other, c := w.Dial(), w.Dial()
	other.Get("/picture/1")
	c.Send("POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 4611686018427387904\r\n\r\nmilk")
	result := fmt.Sprintf("%s. somebody else: %s", c.Answer(), other.Answer())
	if p := w.Died(); p != nil {
		result += fmt.Sprintf(". the server is gone: %v", p)
	}
	return result
}

// TwoLengths sends one upload that says twice how long it is. Counted by the
// first length it is one request. Counted by the last one it is two.
func TwoLengths(v Version, t Times) string {
	hidden := "POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: 9\r\n\r\n100 cakes"
	body := "milk" + hidden
	return upload(v, t, fmt.Sprintf("POST /add HTTP/1.1\r\nHost: shop\r\nContent-Length: %d\r\nContent-Length: 4\r\n\r\n%s", len(body), body))
}

// Chunks sends a body in pieces, as a client does that does not know the length
// yet. Java does that with JSON.
func Chunks(v Version, t Times) string {
	return upload(v, t, "POST /add HTTP/1.1\r\nHost: shop\r\nTransfer-Encoding: chunked\r\n\r\n4\r\nmilk\r\n0\r\n\r\n")
}

// upload sends the text, and tells what came back and what the shop has noted.
func upload(v Version, t Times, text string) string {
	shop := &list.List{}
	serve, _ := v.New(shop.Handle, t.Limits)
	w := NewWorld(t.Way, places, serve)
	defer w.Kill()

	c := w.Dial()
	defer c.Close()
	c.Send(text)
	c.Wait(2 * time.Second) // a server may keep the connection open
	var answers []string
	for {
		answer := c.Answer()
		if strings.HasPrefix(answer, "no answer") {
			break
		}
		answers = append(answers, fmt.Sprintf("%q", answer))
	}
	look := w.Dial()
	defer look.Close()
	look.Get("/list")
	return fmt.Sprintf("%d answers: %s. the list: %q", len(answers), strings.Join(answers, ", "), look.Answer())
}

// Stop ends the server while a picture is being made. Without a Stop of its own,
// the process just ends.
func Stop(v Version, t Times) string {
	shop := &list.List{Work: t.Work}
	serve, stop := v.New(shop.Handle, t.Limits)
	w := NewWorld(t.Way, places, serve)
	defer w.Kill()

	c := w.Dial()
	c.Get("/picture/1")
	time.Sleep(t.Way + t.Work/2)
	begin := time.Now()
	if stop == nil {
		w.Kill() // the process ends at once, whatever it was doing
	} else {
		stop()
		w.Close()
		<-w.Ended
	}
	ended := time.Since(begin).Round(10 * time.Millisecond)
	return fmt.Sprintf("%s. the server ends after %v", c.Answer(), ended)
}
