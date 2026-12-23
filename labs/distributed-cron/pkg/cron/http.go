package cron

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"time"
)

// Handler puts the notes and the inbox on the network.
//
//	POST /leases/{name}?holder=a&seconds=15   200, or 409 when somebody else has it
//	GET  /ticks/{job}                         the last tick that is done
//	PUT  /ticks/{job}?tick=2026-05-04T09:00:00Z
//	POST /mails                               one mail. The key is in the header Idempotency-Key
//	GET  /mails                               everything that has arrived
func Handler(notes *Notes, inbox *Inbox) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /leases/{name}", func(w http.ResponseWriter, r *http.Request) {
		hold := notes.LeaseTime
		if text := r.FormValue("seconds"); text != "" {
			var err error
			if hold, err = time.ParseDuration(text + "s"); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
		}
		if r.FormValue("holder") == "" {
			http.Error(w, "who wants to be the holder?", http.StatusBadRequest)
			return
		}
		if !notes.Lease(r.PathValue("name"), r.FormValue("holder"), hold) {
			http.Error(w, "somebody else has it", http.StatusConflict)
		}
	})
	mux.HandleFunc("GET /ticks/{job}", func(w http.ResponseWriter, r *http.Request) {
		answer(w, notes.Last(r.PathValue("job")))
	})
	mux.HandleFunc("PUT /ticks/{job}", func(w http.ResponseWriter, r *http.Request) {
		tick, err := time.Parse(time.RFC3339, r.FormValue("tick"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		notes.Done(r.PathValue("job"), tick)
	})
	mux.HandleFunc("POST /mails", func(w http.ResponseWriter, r *http.Request) {
		var mail Mail
		if err := json.NewDecoder(r.Body).Decode(&mail); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		mail.Key = r.Header.Get("Idempotency-Key")
		inbox.Send(mail)
	})
	mux.HandleFunc("GET /mails", func(w http.ResponseWriter, r *http.Request) {
		answer(w, inbox.Mails())
	})
	return mux
}

func answer(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print(err)
	}
}

// Remote is a store and a mailbox behind a Handler on another machine.
type Remote struct {
	URL  string
	HTTP http.Client // give it a Timeout
}

func (r *Remote) Hold(node string) bool {
	return r.call(http.MethodPost, "/leases/cron?holder="+url.QueryEscape(node), "", nil, nil) == nil
}

func (r *Remote) Last(job string) time.Time {
	var tick time.Time
	if r.call(http.MethodGet, "/ticks/"+url.PathEscape(job), "", nil, &tick) != nil {
		return time.Now() // no answer: act as if nothing is due, and ask again later
	}
	return tick
}

func (r *Remote) Done(job string, tick time.Time) {
	at := url.QueryEscape(tick.UTC().Format(time.RFC3339))
	_ = r.call(http.MethodPut, "/ticks/"+url.PathEscape(job)+"?tick="+at, "", nil, nil) // the log has it
}

func (r *Remote) Send(mail Mail) bool {
	return r.call(http.MethodPost, "/mails", mail.Key, mail, nil) == nil
}

var errHeld = errors.New("somebody else has the lease")

func (r *Remote) call(method, path, key string, body, result any) error {
	data, err := json.Marshal(body)
	if err != nil {
		return err
	}
	request, err := http.NewRequest(method, r.URL+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	if key != "" {
		request.Header.Set("Idempotency-Key", key)
	}
	response, err := r.HTTP.Do(request)
	if err != nil {
		log.Print(err)
		return err
	}
	defer response.Body.Close()
	switch {
	case response.StatusCode == http.StatusConflict:
		return errHeld
	case response.StatusCode != http.StatusOK:
		err := fmt.Errorf("%s %s: %s", method, path, response.Status)
		log.Print(err)
		return err
	case result != nil:
		return json.NewDecoder(response.Body).Decode(result)
	}
	return nil
}
