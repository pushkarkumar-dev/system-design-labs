package trouble

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v2"
)

// The page of this lab has a small copy of the gateway in JavaScript. It writes
// down in testdata/page.json what every phone hears there. Here the same
// scripts run against the real gateways, so that the two can't drift apart.

type pageCase struct {
	Name    string
	Version int
	Ops     [][]any
	Lines   []pageLine
}

type pageLine struct {
	User  string
	Heard []string
}

func TestThePageHearsWhatTheGatewayDoes(t *testing.T) {
	raw, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []pageCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		t.Run(c.Name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				w := New(Versions[c.Version].New(v2.PingEvery, v2.PongWait), time.Hour)
				w.Settle = synctest.Wait
				defer w.Stop()
				got := playPage(t, w, c.Ops)
				if !reflect.DeepEqual(got, c.Lines) {
					t.Errorf("\ngateway %v\npage    %v", got, c.Lines)
				}
			})
		})
	}
}

func playPage(t *testing.T, w *World, ops [][]any) []pageLine {
	phones := map[string]*Phone{}
	for _, user := range []string{"Ann", "Bob", "Cat", "Dan"} {
		phones[user], _ = w.Phone(user)
	}
	for _, op := range ops {
		what := op[0].(string)
		if what == "wait" {
			time.Sleep(time.Duration(op[1].(float64)) * time.Second)
			w.Settle()
			continue
		}
		p := phones[op[1].(string)]
		switch what {
		case "say":
			p.Say(op[2].(string))
		case "tunnel":
			p.Tunnel()
		case "light":
			p.Light()
		case "cut":
			p.Cut()
		case "back":
			again, err := w.Back(p)
			if err != nil {
				t.Fatal(err)
			}
			phones[p.User] = again
		}
		w.Settle()
	}

	var lines []pageLine
	for _, p := range w.phones { // one for each line, in the order of dialling
		heard := []string{}
		for _, e := range p.Heard() {
			if e.Event.Event == "token" {
				continue
			}
			number := ""
			if e.Number > 0 {
				number = strconv.FormatUint(e.Number, 10)
			}
			said := e.Text
			if e.Event.Event != "message" {
				said = strings.Join(e.Here, ",")
			}
			heard = append(heard, fmt.Sprintf("%c%s:%s:%s", e.Event.Event[0], number, e.User, said))
		}
		if n := len(heard); n > 12 {
			middle := fmt.Sprintf("and %d more", n-12)
			heard = append(append(heard[:6:6], middle), heard[n-6:]...)
		}
		lines = append(lines, pageLine{p.User, heard})
	}
	return lines
}
