package discovery

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// stillHere is how often the registry writes to a caller that watches, also when
// nothing has changed. A connection can die without a word, and then both sides
// would wait for ever.
const stillHere = 10 * time.Second

// reconnect is how long a caller waits before it connects again. A test cannot
// wait that long.
var reconnect = time.Second

// Handler puts a registry on the network.
//
//	PUT    /services/{service}/{id}   {"addr":"10.0.0.1:8080"}: register, or renew
//	DELETE /services/{service}/{id}   take a server out
//	GET    /services/{service}        the list
//	GET    /services/{service}/watch  the list now and after every change, as
//	                                  server-sent events
//	GET    /health
func Handler(registry *WatchRegistry) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("PUT /services/{service}/{id}", func(w http.ResponseWriter, r *http.Request) {
		inst := Instance{}
		err := json.NewDecoder(r.Body).Decode(&inst)
		if err != nil || inst.Addr == "" {
			http.Error(w, `want {"addr":"host:port"}`, http.StatusBadRequest)
			return
		}
		inst.Service, inst.ID = r.PathValue("service"), r.PathValue("id")
		registry.Register(inst)
		writeJSON(w, map[string]float64{"ttlSeconds": registry.ttl.Seconds()})
	})
	mux.HandleFunc("DELETE /services/{service}/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !registry.Deregister(r.PathValue("service"), r.PathValue("id")) {
			http.Error(w, "no such server", http.StatusNotFound)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /services/{service}", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, registry.Lookup(r.PathValue("service")))
	})
	mux.HandleFunc("GET /services/{service}/watch", func(w http.ResponseWriter, r *http.Request) {
		lists, stop := registry.Watch(r.PathValue("service"))
		defer stop()
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		quiet := time.NewTicker(stillHere)
		defer quiet.Stop()
		for {
			select {
			case list := <-lists:
				line, _ := json.Marshal(list)
				fmt.Fprintf(w, "data: %s\n\n", line)
			case <-quiet.C:
				fmt.Fprint(w, ": still here\n\n")
			case <-r.Context().Done():
				return
			}
			if http.NewResponseController(w).Flush() != nil {
				return
			}
		}
	})
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]string{"status": "ok"})
	})
	return mux
}

func writeJSON(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(body) // an error means that nobody listens any more
}

// Remote is a registry on another machine, for example "http://127.0.0.1:8080".
type Remote string

func (r Remote) path(parts ...string) string {
	path := string(r) + "/services"
	for _, part := range parts {
		path += "/" + url.PathEscape(part)
	}
	return path
}

// Register writes a server in, or renews its lease.
func (r Remote) Register(inst Instance) error {
	body, _ := json.Marshal(inst)
	req, err := http.NewRequest(http.MethodPut, r.path(inst.Service, inst.ID), bytes.NewReader(body))
	if err != nil {
		return err
	}
	return call(req, nil)
}

// Deregister takes a server out.
func (r Remote) Deregister(service, id string) error {
	req, err := http.NewRequest(http.MethodDelete, r.path(service, id), nil)
	if err != nil {
		return err
	}
	return call(req, nil)
}

// Lookup returns the servers of a service.
func (r Remote) Lookup(service string) ([]Instance, error) {
	req, err := http.NewRequest(http.MethodGet, r.path(service), nil)
	if err != nil {
		return nil, err
	}
	var list []Instance
	return list, call(req, &list)
}

func call(req *http.Request, answer any) error {
	client := http.Client{Timeout: 2 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		text, _ := io.ReadAll(io.LimitReader(resp.Body, 200))
		return fmt.Errorf("%s: %s", resp.Status, bytes.TrimSpace(text))
	}
	if answer == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(answer)
}

// Watch gives every list to update. It returns when the connection breaks, or
// when nothing has come for 30 seconds.
func (r Remote) Watch(ctx context.Context, service string, update func([]Instance)) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	silence := time.AfterFunc(3*stillHere, cancel)
	defer silence.Stop()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, r.path(service, "watch"), nil)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("watch: %s", resp.Status)
	}
	lines := bufio.NewReader(resp.Body)
	for {
		line, err := lines.ReadString('\n')
		if err != nil {
			return err
		}
		silence.Reset(3 * stillHere)
		data, isList := strings.CutPrefix(line, "data: ")
		if !isList {
			continue
		}
		var list []Instance
		if err := json.Unmarshal([]byte(data), &list); err != nil {
			return err
		}
		update(list)
	}
}

// Follow keeps the list of a caller fresh until the context ends. When the
// connection breaks, the caller works on with its old list, and we try again.
func (r Remote) Follow(ctx context.Context, service string, caller *WatchingCaller) {
	for ctx.Err() == nil {
		_ = r.Watch(ctx, service, caller.Update)
		select {
		case <-ctx.Done():
		case <-time.After(reconnect):
		}
	}
}
