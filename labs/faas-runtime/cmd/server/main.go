// Command server runs one function for everybody who asks over HTTP.
//
//	go run ./cmd/server -version 1
//
//	curl -d 1000003 localhost:8080/invoke/primes
//	curl -d hang    localhost:8080/invoke/primes     (stopped after 2 seconds)
//	curl -d crash   localhost:8080/invoke/primes
//	curl localhost:8080/stats/primes
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"io"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/faas-runtime/pkg/faas"
)

func main() {
	primes := faas.Primes(2_000_000)
	faas.RoomMain(primes) // every room is this program, started once more

	addr := flag.String("addr", "localhost:8080", "address to listen on")
	version := flag.Int("version", 3, "0, 1, 2 or 3")
	keep := flag.Duration("keep", time.Minute, "how long a room waits for the next call")
	flag.Parse()

	runtime, err := faas.NewRuntime(*version, primes, faas.Processes{Log: os.Stderr}, *keep)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("v%d is ready, http://%s", *version, *addr)
	log.Fatal(http.ListenAndServe(*addr, handler(map[string]*faas.Runtime{primes.Name: runtime})))
}

func handler(functions map[string]*faas.Runtime) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /invoke/{name}", func(w http.ResponseWriter, r *http.Request) {
		runtime := functions[r.PathValue("name")]
		if runtime == nil {
			http.Error(w, "there is no function with this name", http.StatusNotFound)
			return
		}
		input, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		begin := time.Now()
		output, err := runtime.Invoke(r.Context(), string(input))
		log.Printf("%q took %v %v", input, time.Since(begin).Round(100*time.Microsecond), err)
		switch {
		case errors.Is(err, faas.ErrTimeout):
			http.Error(w, err.Error(), http.StatusGatewayTimeout)
		case err != nil:
			http.Error(w, err.Error(), http.StatusBadGateway)
		default:
			io.WriteString(w, output)
		}
	})
	mux.HandleFunc("GET /stats/{name}", func(w http.ResponseWriter, r *http.Request) {
		runtime := functions[r.PathValue("name")]
		if runtime == nil {
			http.Error(w, "there is no function with this name", http.StatusNotFound)
			return
		}
		s := runtime.Stats()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{
			"calls": s.Calls, "cold": s.Cold, "restored": s.Restored, "warm": s.Warm,
			"timeouts": s.Timeouts, "crashes": s.Crashes, "open": runtime.Free(),
			"gbSeconds": s.Bill.GBSeconds, "dollars": s.Bill.Dollars(),
		})
	})
	return mux
}
