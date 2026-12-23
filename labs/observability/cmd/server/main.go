// cmd/server runs the shop, watched by one of the four versions.
//
//	go run ./cmd/server -version 3
//
//	curl -X POST 'localhost:8765/buy?customer=ana&item=bread'
//	curl -X POST 'localhost:8765/buy?customer=fay&item=cake'
//	curl 'localhost:8765/bars?service=gateway'    the bars, with a trace in each (v1, v3)
//	curl 'localhost:8765/traces/<trace>'          one request through all services (v3)
//	curl 'localhost:8765/log?customer=fay'        lines (v2, v3)
//	curl 'localhost:8765/metrics'                 the numbers, for Prometheus (v0, v1, v3)
//
// POST /spans takes a piece of a trace from another program (v3). The Java
// service in java-integration uses it.
//
// It listens on this computer only: there is no login.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/shop"
)

func main() {
	version := flag.Int("version", 3, "who watches: 0 average, 1 bars, 2 lines, 3 traces")
	address := flag.String("addr", "127.0.0.1:8765", "where to listen")
	flag.Parse()

	watcher := choose(*version)
	store, err := shop.Open(watcher, obs.WallClock{})
	if err != nil {
		log.Fatal(err)
	}
	defer store.Close()

	server := &http.Server{Addr: *address, Handler: routes(watcher, store.Gateway)}
	go func() {
		log.Printf("v%d watches the shop on http://%s", *version, *address)
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	go ring(watcher)

	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	<-stop.Done()
	_ = server.Close()
}

func choose(version int) obs.Version {
	lines := obs.NewLog(os.Stdout, 10_000)
	bars := obs.NewHistogram(obs.Borders)
	switch version {
	case 0:
		return obs.NewAverage()
	case 1:
		return bars
	case 2:
		return lines
	case 3:
		return obs.NewTracing(bars, lines, obs.RandomID)
	}
	log.Fatalf("there is no version %d", version)
	return nil
}

// routes puts the gateway next to the pages for the people who run the shop.
// Only the gateway is watched: a scrape or a health check is not a customer,
// and counting it would make every average look better.
func routes(v obs.Version, gateway http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("POST /buy", gateway)
	mux.HandleFunc("GET /metrics", obs.Metrics(v))
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		answer(w, map[string]string{"status": "ok"})
	})

	var bars *obs.Histogram
	var lines *obs.Log
	switch v := v.(type) {
	case *obs.Histogram:
		bars = v
	case *obs.Log:
		lines = v
	case *obs.Tracing:
		bars, lines = v.Bars, v.Log
		mux.HandleFunc("GET /traces/{id}", func(w http.ResponseWriter, r *http.Request) {
			answer(w, pieces(v.Trace(r.PathValue("id"))))
		})
		mux.HandleFunc("POST /spans", func(w http.ResponseWriter, r *http.Request) {
			var piece obs.Request
			err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10_000)).Decode(&piece)
			if err == nil {
				err = v.Take(piece)
			}
			if err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			w.WriteHeader(http.StatusAccepted)
		})
	}
	if bars != nil {
		mux.HandleFunc("GET /bars", func(w http.ResponseWriter, r *http.Request) {
			answer(w, row(v, bars, r.URL.Query().Get("service")))
		})
	}
	if lines != nil {
		mux.HandleFunc("GET /log", func(w http.ResponseWriter, r *http.Request) {
			customer := r.URL.Query().Get("customer")
			answer(w, lines.Find(func(line obs.Request) bool {
				return customer == "" || line.Customer == customer
			}))
		})
	}
	return mux
}

// piece is a line of a trace, with the time that the service spent itself.
type piece struct {
	obs.Request
	Own float64 `json:"own_ms"`
}

func pieces(spans []obs.Request) []piece {
	out := []piece{}
	for _, r := range spans {
		out = append(out, piece{r, obs.Own(spans, r)})
	}
	return out
}

// bar is one bar, with the last trace that raised it (v3).
type bar struct {
	Upto  float64 `json:"up_to_ms,omitempty"` // the last bar has no border
	Count int     `json:"count"`
	Trace string  `json:"trace,omitempty"`
}

func row(v obs.Version, bars *obs.Histogram, service string) []bar {
	out := []bar{}
	for i, n := range bars.Bars(service) {
		b := bar{Count: n}
		if i < len(obs.Borders) {
			b.Upto = obs.Borders[i]
		}
		if t, ok := v.(*obs.Tracing); ok {
			last, _ := t.Example(service, i)
			b.Trace = last.Trace
		}
		out = append(out, b)
	}
	return out
}

// ring looks at the gateway every ten seconds. v0 has no bars to look at.
func ring(v obs.Version) {
	bars, ok := v.(*obs.Histogram)
	if t, traced := v.(*obs.Tracing); traced {
		bars, ok = t.Bars, true
	}
	if !ok {
		return
	}
	alarm, err := obs.NewAlarm(bars, "gateway", 1000, 0.01)
	if err != nil {
		log.Fatal(err)
	}
	for range time.Tick(10 * time.Second) {
		if alarm.Look() {
			log.Print("ALARM: in the last ten seconds, one in a hundred or more waited longer than a second")
		}
	}
}

func answer(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
