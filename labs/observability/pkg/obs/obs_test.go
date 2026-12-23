package obs_test

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
)

func took(service string, ms float64) obs.Request {
	return obs.Request{Service: service, Status: 200, Ms: ms}
}

// the story of the lab: 99 requests take 10 ms, and one takes two seconds
func hundred(v obs.Version) {
	for i := 0; i < 99; i++ {
		v.Done(took("gateway", 10))
	}
	v.Done(took("gateway", 2000))
}

// ── v0 ──────────────────────────────────────────────────────────────────────

func TestV0TheAverageHidesTheSlowOne(t *testing.T) {
	a := obs.NewAverage()
	hundred(a)
	if got := a.Mean("gateway"); got != 29.9 {
		t.Errorf("mean %v, want 29.9", got)
	}
	if got := a.Mean("nobody"); got != 0 {
		t.Errorf("mean of a service without requests: %v", got)
	}
}

func TestV0AndV1CountEveryRequestOfManyThreads(t *testing.T) {
	a, h := obs.NewAverage(), obs.NewHistogram(obs.Borders)
	var all sync.WaitGroup
	for i := 0; i < 50; i++ {
		all.Add(1)
		go func() {
			defer all.Done()
			for j := 0; j < 200; j++ {
				a.Done(took("stock", 7))
				h.Done(took("stock", 7))
			}
		}()
	}
	all.Wait()
	_, n, _ := h.Slower("stock", 1000)
	if a.Mean("stock") != 7 || n != 10_000 {
		t.Errorf("mean %v and %d requests, want 7 and 10000", a.Mean("stock"), n)
	}
}

// ── v1 ──────────────────────────────────────────────────────────────────────

func TestV1TheSlowOneStandsAlone(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	hundred(h)
	want := []int{0, 99, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0}
	if got := h.Bars("gateway"); !reflect.DeepEqual(got, want) {
		t.Errorf("bars %v, want %v", got, want)
	}
}

func TestV1ATimeOnTheBorderBelongsToTheBar(t *testing.T) {
	for ms, want := range map[float64]int{0: 0, 5: 0, 5.001: 1, 10: 1, 10_000: 10, 10_001: 11, 30_000: 11} {
		if bar := obs.NewHistogram(obs.Borders).Count(took("stock", ms)); bar.Index != want {
			t.Errorf("%g ms went into bar %d, want %d", ms, bar.Index, want)
		}
	}
}

func TestV1ErrorsHaveARowOfTheirOwn(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	h.Done(obs.Request{Service: "stock", Status: 200, Ms: 7})
	h.Done(obs.Request{Service: "stock", Status: 500, Ms: 7})
	if h.Rows() != 2 || h.Bars("stock")[1] != 2 || h.Failed("stock") != 1 {
		t.Errorf("%d rows, bars %v, %d failed", h.Rows(), h.Bars("stock"), h.Failed("stock"))
	}
}

func TestV1RowsGrowWithTheLabelsAndNotWithTheRequests(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	for i := 0; i < 5000; i++ {
		h.Done(obs.Request{Service: "gateway", Status: 200, Ms: float64(i), Customer: fmt.Sprint(i)})
	}
	if h.Rows() != 1 {
		t.Errorf("5000 customers made %d rows", h.Rows())
	}
}

// The same rules as histogram_quantile in Prometheus.
func TestV1APercentileIsAGuessFromTheBars(t *testing.T) {
	fill := func(slow int, ms float64) *obs.Histogram {
		h := obs.NewHistogram(obs.Borders)
		for i := 0; i < 100; i++ {
			if i < slow {
				h.Done(took("gateway", ms))
			} else {
				h.Done(took("gateway", 10))
			}
		}
		return h
	}
	for _, c := range []struct {
		slow     int
		ms, want float64
		why      string
	}{
		{1, 2000, 10, "one in a hundred is not in the 99th percentile yet"},
		{2, 2000, 1750, "halfway between the borders 1000 and 2500: nobody waited that long"},
		{2, 30_000, 10_000, "after the last border it says the last border"},
	} {
		if got := fill(c.slow, c.ms).Percentile("gateway", 99); got != c.want {
			t.Errorf("%d of 100 at %g ms: p99 is %g, want %g (%s)", c.slow, c.ms, got, c.want, c.why)
		}
	}
	if !math.IsNaN(obs.NewHistogram(obs.Borders).Percentile("gateway", 99)) {
		t.Error("no requests, and still a percentile")
	}
}

func TestV1OnlyABorderCanBeAskedFor(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	hundred(h)
	if slow, all, err := h.Slower("gateway", 1000); slow != 1 || all != 100 || err != nil {
		t.Errorf("%d of %d, %v", slow, all, err)
	}
	if _, _, err := h.Slower("gateway", 1500); err == nil {
		t.Error("the bars cannot know who was slower than 1500 ms")
	}
	if _, err := obs.NewAlarm(h, "gateway", 1500, 0.01); err == nil {
		t.Error("this alarm would never ring")
	}
}

// ── the alarm ───────────────────────────────────────────────────────────────

func TestAlarmStopsWhenTheBadMinuteIsOver(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	alarm, err := obs.NewAlarm(h, "gateway", 1000, 0.01)
	if err != nil {
		t.Fatal(err)
	}
	if alarm.Look() {
		t.Error("rings before anybody came")
	}
	hundred(h)
	if !alarm.Look() {
		t.Error("one in a hundred was slow, and the alarm is silent")
	}
	if alarm.Look() {
		t.Error("nobody came since the last look, and it still rings")
	}
	h.Done(took("gateway", 10))
	if alarm.Look() {
		t.Error("the only new request was fast, and it still rings")
	}
}

func TestAlarmRingsInABadMinuteAfterAGoodMonth(t *testing.T) {
	h := obs.NewHistogram(obs.Borders)
	alarm, _ := obs.NewAlarm(h, "gateway", 1000, 0.01)
	for i := 0; i < 100_000; i++ {
		h.Done(took("gateway", 10))
	}
	if alarm.Look() {
		t.Error("rings in the good month")
	}
	for i := 0; i < 50; i++ {
		h.Done(took("gateway", 5000))
	}
	if !alarm.Look() {
		t.Error("everybody waits five seconds, and the alarm is silent")
	}
}

// ── v2 ──────────────────────────────────────────────────────────────────────

func TestV2OneLineForEveryRequest(t *testing.T) {
	var out strings.Builder
	l := obs.NewLog(&out, 10)
	l.Done(obs.Request{Service: "gateway", Status: 200, Ms: 12.5, Customer: "fay"})
	l.Done(obs.Request{Service: "stock", Status: 200, Ms: 7})
	want := `{"time":"0001-01-01T00:00:00Z","service":"gateway","status":200,"ms":12.5,"customer":"fay"}
{"time":"0001-01-01T00:00:00Z","service":"stock","status":200,"ms":7}
`
	if out.String() != want {
		t.Errorf("got\n%swant\n%s", out.String(), want)
	}
}

func TestV2SearchesOnlyTheLastLines(t *testing.T) {
	l := obs.NewLog(io.Discard, 3)
	for i := 1; i <= 5; i++ {
		l.Done(took("stock", float64(i)))
	}
	found := l.Find(func(obs.Request) bool { return true })
	if len(found) != 3 || found[0].Ms != 3 || found[2].Ms != 5 {
		t.Errorf("found %v", found)
	}
}

// ── v3 ──────────────────────────────────────────────────────────────────────

const (
	trace = "4bf92f3577b34da6a3ce929d0e0e4736"
	span  = "00f067aa0ba902b7"
)

// ids counts, so that a test knows what comes.
func ids() func(int) string {
	n := 0
	return func(bytes int) string { n++; return fmt.Sprintf("%0*x", 2*bytes, n) }
}

func tracing() *obs.Tracing {
	return obs.NewTracing(obs.NewHistogram(obs.Borders), obs.NewLog(io.Discard, 1000), ids())
}

func TestV3AHeaderContinuesTheTrace(t *testing.T) {
	h := http.Header{}
	h.Set("TraceParent", "00-"+trace+"-"+span+"-01")
	var r obs.Request
	tracing().Begin(&r, h)
	if r.Trace != trace || r.Parent != span || len(r.Span) != 16 || r.Span == span {
		t.Errorf("trace %s, parent %s, span %s", r.Trace, r.Parent, r.Span)
	}
}

func TestV3ABrokenHeaderStartsANewTrace(t *testing.T) {
	for _, header := range []string{
		"",
		"hello",
		"00",
		"00-" + trace + "-" + span,              // no flags
		"00-" + trace + "-" + span + "-01-more", // too many parts
		"ff-" + trace + "-" + span + "-01",      // no such version
		"00-" + trace[:31] + "-" + span + "-01", // too short
		"00-" + strings.ToUpper(trace) + "-" + span + "-01", // only small letters
		"00-" + strings.Repeat("z", 32) + "-" + span + "-01",
		"00-" + strings.Repeat("0", 32) + "-" + span + "-01",
		"00-" + trace + "-" + strings.Repeat("0", 16) + "-01",
	} {
		h := http.Header{"Traceparent": {header}}
		var r obs.Request
		tracing().Begin(&r, h)
		if r.Trace == "" || r.Trace == trace || r.Parent != "" {
			t.Errorf("%q: trace %q, parent %q", header, r.Trace, r.Parent)
		}
	}
}

func TestV3ARequestLeavesABarALineAndALink(t *testing.T) {
	v := tracing()
	at := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	for i, one := range []struct {
		id string
		ms float64
	}{{"a", 10}, {"b", 10}, {"c", 2000}} {
		v.Done(obs.Request{Time: at.Add(time.Duration(i) * time.Second), Service: "gateway", Status: 200, Ms: one.ms, Trace: one.id})
	}
	if v.Bars.Bars("gateway")[1] != 2 || len(v.Trace("c")) != 1 {
		t.Error("a bar or a line is missing")
	}
	fast, _ := v.Example("gateway", 1)
	slow, _ := v.Example("gateway", 8)
	if fast.Trace != "b" || slow.Trace != "c" {
		t.Errorf("the bars lead to %q and %q, want b and c", fast.Trace, slow.Trace)
	}
	if _, ok := v.Example("gateway", 2); ok {
		t.Error("an empty bar leads to a trace")
	}
}

func TestV3OwnTimeLeavesOutTheWaiting(t *testing.T) {
	spans := []obs.Request{
		{Service: "gateway", Ms: 2000, Span: "g"},
		{Service: "orders", Ms: 1999, Span: "o", Parent: "g"},
		{Service: "stock", Ms: 1997, Span: "s", Parent: "o"},
	}
	for i, want := range []float64{1, 2, 1997} {
		if got := obs.Own(spans, spans[i]); got != want {
			t.Errorf("%s: %g ms of its own, want %g", spans[i].Service, got, want)
		}
	}
	if got := obs.Slowest(spans).Service; got != "stock" {
		t.Errorf("look at %s", got)
	}
}

func TestV3TakesPiecesFromOtherPrograms(t *testing.T) {
	v := tracing()
	good := obs.Request{Time: time.Unix(1, 0), Service: "web", Status: 200, Ms: 12, Trace: trace, Span: span}
	if err := v.Take(good); err != nil || len(v.Trace(trace)) != 1 {
		t.Errorf("a good piece: %v", err)
	}
	for name, spoil := range map[string]func(*obs.Request){
		"no trace":   func(r *obs.Request) { r.Trace = "" },
		"bad span":   func(r *obs.Request) { r.Span = `"} 1` },
		"bad parent": func(r *obs.Request) { r.Parent = "x" },
		"no service": func(r *obs.Request) { r.Service = "" },
		"no status":  func(r *obs.Request) { r.Status = 0 },
		"no time":    func(r *obs.Request) { r.Time = time.Time{} },
	} {
		bad := good
		spoil(&bad)
		if v.Take(bad) == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

// ── around a service ────────────────────────────────────────────────────────

// last keeps the last request that a service answered.
type last struct{ obs.Request }

func (l *last) Done(r obs.Request) { l.Request = r }

func watched(t *testing.T, service http.HandlerFunc) (seen obs.Request, failed error) {
	t.Helper()
	l := &last{}
	server := httptest.NewServer(obs.Watch(l, obs.NewJumpClock(), "stock", service))
	res, err := http.Post(server.URL+"/?customer=fay", "", nil)
	if err == nil {
		res.Body.Close()
	}
	server.Close() // waits until the service is done
	return l.Request, err
}

func TestWatchKnowsWhoAskedAndWhatTheAnswerWas(t *testing.T) {
	seen, _ := watched(t, func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "yes") })
	if seen.Service != "stock" || seen.Customer != "fay" || seen.Status != 200 {
		t.Errorf("saw %+v", seen)
	}
	seen, _ = watched(t, func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) })
	if seen.Status != 404 {
		t.Errorf("status %d, want 404", seen.Status)
	}
}

func TestWatchARequestThatCrashesLeavesAMark(t *testing.T) {
	seen, err := watched(t, func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })
	if err == nil {
		t.Fatal("the service did not crash")
	}
	if seen.Service != "stock" || seen.Status != 500 {
		t.Errorf("the crash left %+v", seen)
	}
}

// ── the text for Prometheus ─────────────────────────────────────────────────

func scrape(v obs.Version, accept string) (body, kind string, status int) {
	r := httptest.NewRequest("GET", "/metrics", nil)
	r.Header.Set("Accept", accept)
	w := httptest.NewRecorder()
	obs.Metrics(v)(w, r)
	return w.Body.String(), w.Header().Get("Content-Type"), w.Code
}

func TestMetricsOfV0(t *testing.T) {
	a := obs.NewAverage()
	hundred(a)
	body, _, _ := scrape(a, "")
	want := `# TYPE http_request_duration_seconds summary
http_request_duration_seconds_sum{service="gateway"} 2.99
http_request_duration_seconds_count{service="gateway"} 100
`
	if body != want {
		t.Errorf("got\n%s", body)
	}
}

func TestMetricsOfV1CountEverythingFasterToo(t *testing.T) {
	h := obs.NewHistogram([]float64{10, 1000})
	hundred(h)
	body, kind, _ := scrape(h, "")
	want := `# TYPE http_request_duration_seconds histogram
http_request_duration_seconds_bucket{service="gateway",status="200",le="0.01"} 99
http_request_duration_seconds_bucket{service="gateway",status="200",le="1.0"} 99
http_request_duration_seconds_bucket{service="gateway",status="200",le="+Inf"} 100
http_request_duration_seconds_sum{service="gateway",status="200"} 2.99
http_request_duration_seconds_count{service="gateway",status="200"} 100
`
	if body != want || !strings.HasPrefix(kind, "text/plain") {
		t.Errorf("%s\n%s", kind, body)
	}
}

func TestMetricsOfV3NameATraceOnlyInTheNewFormat(t *testing.T) {
	v := tracing()
	v.Done(obs.Request{Service: "stock", Status: 200, Ms: 2000, Trace: trace})
	old, _, _ := scrape(v, "text/plain")
	if strings.Contains(old, trace) {
		t.Error("the old format has no place for a trace")
	}
	body, kind, _ := scrape(v, "application/openmetrics-text; version=1.0.0")
	line := `le="2.5"} 1 # {trace_id="` + trace + `"} 2.0` + "\n"
	if !strings.Contains(body, line) || !strings.HasSuffix(body, "# EOF\n") || !strings.HasPrefix(kind, "application/openmetrics-text") {
		t.Errorf("%s\n%s", kind, body)
	}
}

func TestMetricsAQuoteInANameDoesNotEndTheLabel(t *testing.T) {
	h := obs.NewHistogram([]float64{10})
	h.Done(took(`a"b\c`, 1))
	body, _, _ := scrape(h, "")
	if !strings.Contains(body, `service="a\"b\\c"`) {
		t.Errorf("got\n%s", body)
	}
}

func TestMetricsOfV2DoNotExist(t *testing.T) {
	if _, _, status := scrape(obs.NewLog(io.Discard, 1), ""); status != 404 {
		t.Errorf("status %d", status)
	}
}

// a line can be read back into the same request: the Java service relies on it
func TestARequestSurvivesTheTripThroughJSON(t *testing.T) {
	want := obs.Request{Time: time.Date(2026, 1, 5, 9, 0, 0, 5e6, time.UTC), Service: "web", Status: 502, Ms: 1.25, Customer: "fay", Trace: trace, Span: span, Parent: span}
	data, _ := json.Marshal(want)
	var got obs.Request
	if err := json.Unmarshal(data, &got); err != nil || got != want {
		t.Errorf("%v\n%+v\n%+v", err, got, want)
	}
}
