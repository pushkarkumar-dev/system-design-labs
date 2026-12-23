package trouble

// The page of this lab has a small server of its own, written in JavaScript. It
// writes down what that one answers, in testdata/page.json. Here the same texts
// go to the real servers.
//
//	node tools/labs_check.mjs http-server --write

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/list"
)

type page struct {
	Texts []struct {
		Name, Text    string
		Version       int
		Dies          bool
		Answers, List []string
	}
	Slow []struct {
		Name, First, More            string
		Version, Every, HangsUpAfter int
	}
}

func readPage(t *testing.T) (p page) {
	data, err := os.ReadFile("testdata/page.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestThePageAnswersLikeTheServer(t *testing.T) {
	for _, c := range readPage(t).Texts {
		t.Run(fmt.Sprintf("v%d/%s", c.Version, c.Name), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				shop := &list.List{}
				serve, _ := Versions[c.Version].New(shop.Handle, Real.Limits)
				w := NewWorld(time.Millisecond, 5, serve)
				defer w.Kill()

				conn := w.Dial()
				defer conn.Close()
				go conn.Send(c.Text)
				conn.Wait(2 * time.Second)
				in := bufio.NewReader(conn.Conn)
				answers := []string{}
				for {
					answer, err := http.ReadResponse(in, nil)
					if err != nil {
						break
					}
					body, _ := io.ReadAll(answer.Body)
					answers = append(answers, fmt.Sprintf("%d %s", answer.StatusCode, body))
					if answer.Close {
						break
					}
				}
				if got := w.Died() != nil; got != c.Dies {
					t.Errorf("the server died: %v (%v)", got, w.Died())
				}
				if !slices.Equal(answers, c.Answers) {
					t.Errorf("got  %q\nwant %q", answers, c.Answers)
				}
				after := shop.Handle(&http1.Request{Method: "GET", Path: "/list"}).Body
				if want := strings.Join(c.List, ", "); after != want && !c.Dies {
					t.Errorf("the list is %q, the page says %q", after, want)
				}
				conn.Close()
				time.Sleep(time.Hour)
			})
		})
	}
}

func TestThePageHangsUpLikeTheServer(t *testing.T) {
	for _, c := range readPage(t).Slow {
		t.Run(fmt.Sprintf("v%d/%s", c.Version, c.Name), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				serve, _ := Versions[c.Version].New((&list.List{}).Handle, Real.Limits)
				w := NewWorld(0, 5, serve)
				defer w.Kill()

				conn := w.Dial()
				defer conn.Close()
				begin := time.Now()
				over := make(chan struct{})
				defer close(over)
				go func() {
					conn.Send(c.First)
					for c.Every > 0 {
						select {
						case <-over:
							return
						case <-time.After(time.Duration(c.Every) * time.Second):
							conn.Send(c.More)
						}
					}
				}()
				conn.Wait(time.Minute)
				got := 0
				if _, err := io.ReadAll(conn.Conn); err == nil {
					got = int(time.Since(begin).Round(time.Second) / time.Second)
				}
				if got != c.HangsUpAfter {
					t.Errorf("the server hangs up after %d s, the page says %d", got, c.HangsUpAfter)
				}
			})
		})
	}
}
