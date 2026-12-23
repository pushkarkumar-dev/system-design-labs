package cdn

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// The picture on the lab page runs a small copy of these machines in JavaScript.
// testdata/page_cases.txt says what it did. Here the real machines do the same.
//
// The times are those of the page: a city is 500 ms from the website (in v2:
// 100 ms from the region, and the region 400 ms from the website).
func TestTheMachinesDoWhatThePageShows(t *testing.T) {
	file, err := os.ReadFile("testdata/page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	cases := 0
	for _, block := range strings.Split(strings.TrimSpace(string(file)), "\n\n") {
		lines := strings.Split(block, "\n")
		if !strings.HasPrefix(lines[0], "case ") {
			continue
		}
		cases++
		t.Run(fmt.Sprintf("%s/%d", lines[0][5:], cases), func(t *testing.T) {
			bubble(t, func(t *testing.T) { play(t, lines) })
		})
	}
	if cases != 9 {
		t.Errorf("%d cases", cases)
	}
}

// far is an origin, or a region, that is some way off.
type far struct {
	next   http.RoundTripper
	oneWay time.Duration
}

func (f far) RoundTrip(r *http.Request) (*http.Response, error) {
	time.Sleep(f.oneWay)
	answer, err := f.next.RoundTrip(r)
	time.Sleep(f.oneWay)
	return answer, err
}

func play(t *testing.T, lines []string) {
	version, _ := strconv.Atoi(lines[0][len("case v"):])
	var mu sync.Mutex
	edition, down, asked := 1, false, 0
	website := origin(func(r *http.Request) (*http.Response, error) {
		mu.Lock()
		defer mu.Unlock()
		asked++
		w := httptest.NewRecorder()
		if down {
			w.WriteHeader(http.StatusInternalServerError)
		} else {
			w.Header().Set("Cache-Control", "max-age=10, stale-while-revalidate=10, stale-if-error=60")
			io.WriteString(w, strconv.Itoa(edition))
		}
		return w.Result(), nil
	})
	var n *Network
	if version == 2 {
		region := NewCoalescing(far{website, 400 * time.Millisecond}, mega)
		n = &Network{Region: region}
		for range 3 {
			n.Cities = append(n.Cities, NewCoalescing(far{region, 100 * time.Millisecond}, mega))
		}
	} else {
		n = NewNetwork(version, 3, mega, far{website, 500 * time.Millisecond})
	}

	var all sync.WaitGroup
	var results []func()
	for _, line := range lines[1 : len(lines)-1] {
		word := strings.Fields(line)
		ms, _ := strconv.Atoi(word[0])
		time.Sleep(time.Duration(ms) * time.Millisecond)
		switch word[1] {
		case "down", "up":
			mu.Lock()
			down = word[1] == "down"
			mu.Unlock()
		case "change":
			mu.Lock()
			edition++
			mu.Unlock()
			for _, city := range n.Cities {
				city.Purge("/")
			}
			if n.Region != nil {
				n.Region.Purge("/")
			}
		case "visit":
			city, _ := strconv.Atoi(word[2])
			count, _ := strconv.Atoi(word[3])
			got := make([]string, count)
			for i := range got {
				all.Go(func() { got[i] = outcome(n.Cities[city]) })
			}
			results = append(results, func() {
				if want := strings.Join(word[4:], " "); tally(got) != want {
					t.Errorf("%q\n  the real machines: %s", line, tally(got))
				}
			})
			// let them arrive before the next thing happens
			time.Sleep(0)
		}
	}
	all.Wait()
	for _, check := range results {
		check()
	}
	mu.Lock()
	defer mu.Unlock()
	if want := lines[len(lines)-1]; want != fmt.Sprintf("asked %d", asked) {
		t.Errorf("the page: %s. The website was asked %d times", want, asked)
	}
}

// outcome is how:edition:waited for one visitor, as the page writes it.
func outcome(edge *Edge) string {
	start := time.Now()
	v := visit(edge, "/")
	how, _, _ := strings.Cut(v.cache, ",")
	body := v.body
	if v.status != 200 {
		how, body = strconv.Itoa(v.status), "0"
	}
	return fmt.Sprintf("%s:%s:%d", how, body, time.Since(start).Milliseconds())
}

func tally(all []string) string {
	seen := map[string]int{}
	for _, one := range all {
		seen[one]++
	}
	var list []string
	for k, n := range seen {
		list = append(list, fmt.Sprintf("%s:%d", k, n))
	}
	slices.Sort(list)
	return strings.Join(list, " ")
}
