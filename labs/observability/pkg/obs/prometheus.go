package obs

import (
	"bytes"
	"fmt"
	"io"
	"maps"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

const metric = "http_request_duration_seconds"

const openMetrics = "application/openmetrics-text"

// Metrics answers Prometheus when it comes for the numbers. v2 has none.
func Metrics(v Version) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var text bytes.Buffer
		kind := "text/plain; version=0.0.4; charset=utf-8"
		switch v := v.(type) {
		case *Average:
			v.writeText(&text)
		case *Histogram:
			v.writeText(&text, nil)
		case *Tracing:
			// Only the newer format has a place for the trace of a bar.
			if strings.Contains(r.Header.Get("Accept"), openMetrics) {
				kind = openMetrics + "; version=1.0.0; charset=utf-8"
				v.Bars.writeText(&text, v.exampleOf)
				text.WriteString("# EOF\n")
			} else {
				v.Bars.writeText(&text, nil)
			}
		default:
			http.Error(w, "this version keeps no numbers", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", kind)
		_, _ = w.Write(text.Bytes())
	}
}

func (a *Average) writeText(w io.Writer) {
	a.mu.Lock()
	defer a.mu.Unlock()
	fmt.Fprintf(w, "# TYPE %s summary\n", metric)
	for _, service := range slices.Sorted(maps.Keys(a.count)) {
		label := `service="` + escape.Replace(service) + `"`
		fmt.Fprintf(w, "%s_sum{%s} %s\n", metric, label, seconds(a.total[service]))
		fmt.Fprintf(w, "%s_count{%s} %d\n", metric, label, a.count[service])
	}
}

// writeText turns our bars into theirs. In Prometheus a bar also counts all the
// faster requests (le means "less or equal"), and the times are in seconds.
func (h *Histogram) writeText(w io.Writer, example func(Bar) (Request, bool)) {
	h.mu.Lock()
	defer h.mu.Unlock()
	fmt.Fprintf(w, "# TYPE %s histogram\n", metric)
	for _, who := range slices.SortedFunc(maps.Keys(h.rows), compareLabels) {
		label := fmt.Sprintf(`service="%s",status="%d"`, escape.Replace(who.Service), who.Status)
		sum := 0
		for i, n := range h.rows[who] {
			sum += n
			le := "+Inf"
			if i < len(h.borders) {
				le = seconds(h.borders[i])
			}
			fmt.Fprintf(w, `%s_bucket{%s,le="%s"} %d`, metric, label, le, sum)
			if example != nil {
				if r, ok := example(Bar{who, i}); ok {
					fmt.Fprintf(w, ` # {trace_id="%s"} %s`, r.Trace, seconds(r.Ms))
				}
			}
			fmt.Fprintln(w)
		}
		fmt.Fprintf(w, "%s_sum{%s} %s\n", metric, label, seconds(h.total[who]))
		fmt.Fprintf(w, "%s_count{%s} %d\n", metric, label, sum)
	}
}

func (t *Tracing) exampleOf(bar Bar) (Request, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	r, ok := t.example[bar]
	return r, ok
}

func compareLabels(a, b Labels) int {
	if a.Service != b.Service {
		return strings.Compare(a.Service, b.Service)
	}
	return a.Status - b.Status
}

// escape is for words from outside: a quote in a name must not end the label.
var escape = strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`)

// seconds always has a point or an exponent, as the newer format wants it.
func seconds(ms float64) string {
	s := strconv.FormatFloat(ms/1000, 'g', -1, 64)
	if !strings.ContainsAny(s, ".e") {
		s += ".0"
	}
	return s
}
