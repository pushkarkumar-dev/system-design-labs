// Package trouble does the same four things to every version, over a real
// connection, and says what came out of it. The demo prints this as a table,
// and the test checks the table.
package trouble

import (
	"bufio"
	"context"
	"fmt"
	"net"
	"os"
	"os/exec"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/rpc"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/stock"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v1"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v2"
	"github.com/pushkar1005/system-design-labs/labs/rpc-framework/pkg/v3"
)

type Caller interface {
	Call(ctx context.Context, method string, args, result any) error
	Close() error
}

type Version struct {
	Name   string
	Serve  func(net.Conn, rpc.Service) error
	Client func(net.Conn) Caller
}

var Versions = []Version{
	{"v0", v0.Serve, func(c net.Conn) Caller { return v0.NewClient(c) }},
	{"v1", v1.Serve, func(c net.Conn) Caller { return v1.NewClient(c) }},
	{"v2", v2.Serve, func(c net.Conn) Caller { return v2.NewClient(c) }},
	{"v3",
		func(c net.Conn, s rpc.Service) error { return v3.NewServer(s).Serve(c) },
		func(c net.Conn) Caller { return v3.NewClient(c) }},
}

// Connect starts a stock room and gives back a caller that is connected to it.
// Both ends get at most `lumps` bytes at a time.
func Connect(v Version, room stock.Room, lumps int) (Caller, func()) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	cut := func(c net.Conn) net.Conn { return &rpc.Lumps{Conn: c, Size: lumps} }
	go rpc.Listen(l, func(c net.Conn) error { return v.Serve(cut(c), room.Service()) })
	conn, err := net.Dial("tcp", l.Addr().String())
	if err != nil {
		panic(err)
	}
	client := v.Client(cut(conn))
	return client, func() { client.Close(); l.Close() }
}

func ask(c Caller, item string) string {
	var pieces int
	if err := c.Call(context.Background(), "Stock.Count", item, &pieces); err != nil {
		return "error: " + err.Error()
	}
	return fmt.Sprintf("%d %s", pieces, item)
}

// Lumps asks one question while the wire hands over `size` bytes at a time.
func Lumps(v Version, size int) string {
	client, stop := Connect(v, stock.Room{}, size)
	defer stop()
	return ask(client, "tea")
}

// gate is a walk along the shelves that takes until somebody opens the gate.
type gate struct {
	started, open, ended chan struct{}
}

func newGate() gate {
	return gate{make(chan struct{}), make(chan struct{}), make(chan struct{})}
}

func (g gate) walk(ctx context.Context) error {
	defer close(g.ended)
	close(g.started)
	select {
	case <-g.open:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// SlowFirst makes a slow call and then a quick one, and waits this long to see
// if the quick one comes back first.
func SlowFirst(v Version, patience time.Duration) string {
	g := newGate()
	client, stop := Connect(v, stock.Room{Walk: g.walk}, 4096)
	defer stop()
	go client.Call(context.Background(), "Stock.CountAll", nil, nil)
	<-g.started

	quick := make(chan struct{})
	go func() {
		client.Call(context.Background(), "Stock.Count", "tea", nil)
		close(quick)
	}()
	select {
	case <-quick:
		close(g.open)
		return "comes first"
	case <-time.After(patience):
		close(g.open)
		<-quick
		return "waits"
	}
}

// GiveUp makes a slow call and stops waiting. Does the server stop too, within
// this time? And what does the next caller get, who asks for milk?
func GiveUp(v Version, patience time.Duration) (server, next string) {
	g := newGate()
	client, stop := Connect(v, stock.Room{Walk: g.walk}, 4096)
	defer stop()
	ctx, done := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer done()
	client.Call(ctx, "Stock.CountAll", nil, nil)
	<-g.started

	select {
	case <-g.ended:
		server = "stops"
	case <-time.After(patience):
		server = "works on"
		close(g.open)
		<-g.ended
	}
	return server, ask(client, "milk")
}

// ── a function that panics ───────────────────────────────────────────────────

const childName = "RPC_LAB_SERVE"

// ServeIfChild has to be the first call in main. A panic ends the whole program,
// so Panic starts a second copy of this program as the server.
func ServeIfChild() {
	for _, v := range Versions {
		if v.Name != os.Getenv(childName) {
			continue
		}
		l, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			panic(err)
		}
		fmt.Println(l.Addr())
		rpc.Listen(l, func(c net.Conn) error { return v.Serve(c, stock.Room{}.Service()) })
	}
}

// Panic makes one caller ask for shelf 7, which does not exist. What does that
// caller hear, and what does somebody else get after it?
func Panic(v Version) (caller, other string) {
	program, err := os.Executable()
	if err != nil {
		panic(err)
	}
	child := exec.Command(program)
	child.Env = append(os.Environ(), childName+"="+v.Name)
	out, err := child.StdoutPipe()
	if err != nil {
		panic(err)
	}
	if err := child.Start(); err != nil {
		panic(err)
	}
	defer child.Wait()
	defer child.Process.Kill()
	addr, err := bufio.NewReader(out).ReadString('\n')
	if err != nil {
		panic(err)
	}

	dial := func() Caller {
		conn, err := net.Dial("tcp", strings.TrimSpace(addr))
		if err != nil {
			panic(err)
		}
		return v.Client(conn)
	}
	one, two := dial(), dial()
	defer one.Close()
	defer two.Close()
	ask(two, "tea") // the second caller is connected and works
	caller = "error: " + one.Call(context.Background(), "Stock.OnShelf", 7, nil).Error()
	return caller, ask(two, "tea")
}
