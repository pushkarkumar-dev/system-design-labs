package trouble

import (
	"io"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/v1"
)

// What every event does to every version. The clock is not real, so ten minutes
// cost nothing.
func TestEventsAndVersions(t *testing.T) {
	want := map[string][4]string{
		"a page with ten pictures": {
			"10 connections, 2s",
			"1 connections, 1.1s",
			"1 connections, 200ms",
			"1 connections, 200ms",
		},
		"twenty slow senders on twenty places, then a normal client": {
			"no answer after 10m0.1s",
			"no answer after 10m0.1s",
			"no answer after 10m0.1s",
			"200 after 4.9s",
		},
		"a body of 4 exabytes, it says": {
			"501 only GET works here. somebody else: 200 picture 1",
			"no answer, closed. somebody else: no answer, closed. the server is gone: runtime error: makeslice: len out of range",
			"no answer, closed. somebody else: no answer, closed. the server is gone: runtime error: makeslice: len out of range",
			"413 Request Entity Too Large. somebody else: 200 picture 1",
		},
		"one request with two lengths": {
			`1 answers: "501 only GET works here". the list: "200 "`,
			`2 answers: "200 added milk", "200 added 100 cakes". the list: "200 milk, 100 cakes"`,
			`2 answers: "200 added milk", "200 added 100 cakes". the list: "200 milk, 100 cakes"`,
			`1 answers: "400 Bad Request". the list: "200 "`,
		},
		"an upload in chunks, without a length": {
			`1 answers: "501 only GET works here". the list: "200 "`,
			`1 answers: "200 added ". the list: "200 "`,
			`1 answers: "200 added ". the list: "200 "`,
			`1 answers: "200 added milk". the list: "200 milk"`,
		},
		"the server has to stop while somebody waits for a picture": {
			"no answer, closed. the server ends after 0s",
			"no answer, closed. the server ends after 0s",
			"200 picture 1. the server ends after 50ms",
			"200 picture 1. the server ends after 50ms",
		},
	}
	for _, event := range Events {
		for i, version := range Versions {
			t.Run(event.Name+"/"+version.Name, func(t *testing.T) {
				synctest.Test(t, func(t *testing.T) {
					if got := event.Try(version, Real); got != want[event.Name][i] {
						t.Errorf("\ngot  %s\nwant %s", got, want[event.Name][i])
					}
					time.Sleep(time.Hour) // until everything that is still under way has arrived
				})
			})
		}
	}
}

// The network in memory only acts as if a panic ended everything. Here a real
// process with v1 gets the same request.
func TestThePanicEndsTheProcess(t *testing.T) {
	if os.Getenv("SERVE_V1") != "" {
		w := NewWorld(0, places, (&v1.Server{Handle: (&list.List{}).Handle}).Serve)
		w.dies = true
		w.Dial().Send("POST /add HTTP/1.1\r\nContent-Length: 4611686018427387904\r\n\r\n")
		time.Sleep(10 * time.Second)
		os.Exit(0)
	}
	child := exec.Command(os.Args[0], "-test.run=TestThePanicEndsTheProcess")
	child.Env = append(os.Environ(), "SERVE_V1=yes")
	out, err := child.CombinedOutput()
	if err == nil || !strings.Contains(string(out), "makeslice: len out of range") {
		t.Errorf("the process ended with %v:\n%s", err, out)
	}
}

// A real client from the standard library against every version.
func TestARealClient(t *testing.T) {
	for _, version := range Versions {
		t.Run(version.Name, func(t *testing.T) {
			shop := &list.List{}
			serve, _ := version.New(shop.Handle, Real.Limits)
			w := NewWorld(0, places, serve)
			defer w.Kill()
			client := &http.Client{Transport: &http.Transport{DialContext: w.DialContext}}
			defer client.CloseIdleConnections()

			if version.Name != "v0" {
				answer, err := client.Post("http://shop/add", "text/plain", strings.NewReader("milk"))
				if err != nil {
					t.Fatal(err)
				}
				answer.Body.Close()
			}
			answer, err := client.Get("http://shop/list")
			if err != nil {
				t.Fatal(err)
			}
			body, err := io.ReadAll(answer.Body)
			answer.Body.Close()
			want := "milk"
			if version.Name == "v0" {
				want = ""
			}
			if string(body) != want || err != nil {
				t.Errorf("got %q, %v", body, err)
			}
		})
	}
}
