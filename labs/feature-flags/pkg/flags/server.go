package flags

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"
)

const (
	ping     = 15 * time.Second // on every line, so that an app notices when it is dead
	bodySize = 1 << 20
)

// Routes is the API of the server. Whoever changes a flag says a name:
//
//	curl -u ana: -X PATCH localhost:9090/flags/new-checkout -d '{"on": false}'
//
// The password is not checked. So listen on this machine only.
func Routes(s *Store) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /flags", func(w http.ResponseWriter, r *http.Request) { answer(w, s.All()) })
	mux.HandleFunc("GET /log", func(w http.ResponseWriter, r *http.Request) { answer(w, s.Log(r.FormValue("flag"))) })
	mux.HandleFunc("GET /flags/stream", s.stream)
	mux.HandleFunc("GET /flags/{name}/evaluate", s.evaluate)
	mux.HandleFunc("PUT /flags/{name}", s.change(put))
	mux.HandleFunc("PATCH /flags/{name}", s.change(patch))
	mux.HandleFunc("DELETE /flags/{name}", s.change(remove))
	return mux
}

// evaluate is for a person with curl. An app does not ask the server for every
// user: it has a Client.
func (s *Store) evaluate(w http.ResponseWriter, r *http.Request) {
	flag, known := s.Get(r.PathValue("name"))
	if !known {
		http.Error(w, ErrUnknown.Error(), http.StatusNotFound)
		return
	}
	user := User{ID: r.FormValue("user"), Email: r.FormValue("email")}
	answer(w, map[string]any{"flag": flag.Name, "user": user.ID, "seat": Seat(user.ID, flag.Name), "on": For(flag, user)})
}

func (s *Store) change(how func(*Store, *http.Request, string, string) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		who, _, _ := r.BasicAuth()
		if who == "" {
			w.Header().Set("WWW-Authenticate", `Basic realm="your name; the password is not checked"`)
			http.Error(w, "who are you? With curl: -u <name>:", http.StatusUnauthorized)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, bodySize)
		name := r.PathValue("name")
		switch err := how(s, r, name, who); {
		case errors.Is(err, ErrUnknown):
			http.Error(w, err.Error(), http.StatusNotFound)
		case err != nil:
			http.Error(w, err.Error(), http.StatusBadRequest)
		default:
			flag, _ := s.Get(name)
			answer(w, flag)
		}
	}
}

func put(s *Store, r *http.Request, name, who string) error {
	flag := Flag{Name: name}
	if err := read(r, &flag); err != nil {
		return err
	}
	if flag.Name != name {
		return fmt.Errorf("the address says %q, and the flag says %q", name, flag.Name)
	}
	return s.Put(flag, who)
}

// patch changes only what the body names. "on": false leaves the rules alone.
func patch(s *Store, r *http.Request, name, who string) error {
	var body struct {
		On    *bool   `json:"on"`
		Rules *[]Rule `json:"rules"`
		Note  *string `json:"note"`
	}
	if err := read(r, &body); err != nil {
		return err
	}
	return s.Edit(name, who, func(flag *Flag) {
		if body.On != nil {
			flag.On = *body.On
		}
		if body.Rules != nil {
			flag.Rules = *body.Rules
		}
		if body.Note != nil {
			flag.Note = *body.Note
		}
	})
}

func remove(s *Store, _ *http.Request, name, who string) error {
	return s.Delete(name, who)
}

func read(r *http.Request, into any) error {
	body := json.NewDecoder(r.Body)
	body.DisallowUnknownFields() // "enabled" instead of "on" must not look like a success
	return body.Decode(into)
}

// stream is the line to one app: first all flags, then every change.
func (s *Store) stream(w http.ResponseWriter, r *http.Request) {
	now, line := s.Watch()
	defer s.Leave(line)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	out := http.NewResponseController(w)
	send := func(format string, args ...any) error {
		_ = out.SetWriteDeadline(time.Now().Add(s.tooLong))
		if _, err := fmt.Fprintf(w, format, args...); err != nil {
			return err
		}
		return out.Flush()
	}

	quiet := time.NewTicker(ping)
	defer quiet.Stop()
	err := send("event: all\ndata: %s\n\n", text(now))
	for err == nil {
		select {
		case change, open := <-line:
			if !open {
				return // too slow, or the server ends
			}
			err = send("event: change\ndata: %s\n\n", text(change))
		case <-quiet.C:
			err = send(": still here\n\n")
		case <-r.Context().Done():
			return
		}
	}
}

func text(v any) []byte {
	data, _ := json.Marshal(v)
	return data
}

func answer(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(append(text(v), '\n'))
}
