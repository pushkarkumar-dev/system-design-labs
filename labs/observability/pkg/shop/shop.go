// Package shop is what the versions watch: three services that call each other
// over HTTP.
//
//	customer ──► gateway, 1 ms ──► orders, 2 ms ──► stock, 7 ms
//
// So a loaf of bread takes 10 ms. Four other things make trouble. A cake takes
// two seconds in stock, and wine takes two seconds in orders. Eggs make stock
// crash, and for ice it never comes back.
package shop

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/observability/pkg/obs"
)

// Shop runs the three services on this computer.
type Shop struct {
	// Gateway is the service that customers talk to.
	Gateway http.Handler

	// Forgets names a service that does not hand the trace on to the next one.
	Forgets string

	clock   obs.Clock
	client  *http.Client
	address map[string]string
	servers []*http.Server
}

// Open starts the services. The version watches all three.
func Open(v obs.Version, clock obs.Clock) (*Shop, error) {
	s := &Shop{clock: clock, client: &http.Client{Transport: &http.Transport{}}, address: map[string]string{}}
	for _, service := range []struct {
		name string
		does http.HandlerFunc
	}{{"gateway", s.gateway}, {"orders", s.orders}, {"stock", s.stock}} {
		listener, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			s.Close()
			return nil, err
		}
		server := &http.Server{Handler: obs.Watch(v, clock, service.name, service.does)}
		s.servers = append(s.servers, server)
		s.address[service.name] = "http://" + listener.Addr().String()
		go server.Serve(listener)
	}
	s.Gateway = s.servers[0].Handler
	return s, nil
}

// Close stops the services, the gateway first. A request that is under way has
// five seconds to finish.
func (s *Shop) Close() {
	for _, server := range s.servers {
		s.client.CloseIdleConnections() // or the services wait for them
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if server.Shutdown(ctx) != nil {
			server.Close()
		}
		cancel()
	}
}

// Buy is a customer at the gateway. It returns the status of the answer.
func (s *Shop) Buy(ctx context.Context, customer, item string) (int, error) {
	q := url.Values{"customer": {customer}, "item": {item}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.address["gateway"]+"/buy?"+q.Encode(), nil)
	if err != nil {
		return 0, err
	}
	res, err := s.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	_, err = io.Copy(io.Discard, res.Body)
	return res.StatusCode, err
}

func (s *Shop) gateway(w http.ResponseWriter, r *http.Request) {
	s.clock.Sleep(1 * time.Millisecond)
	s.ask("gateway", "orders", w, r, r.URL.Query())
}

func (s *Shop) orders(w http.ResponseWriter, r *http.Request) {
	s.clock.Sleep(2 * time.Millisecond)
	item := r.URL.Query().Get("item")
	if item == "wine" { // is the customer old enough?
		s.clock.Sleep(1990 * time.Millisecond)
	}
	// Stock has to know what, but not for whom.
	s.ask("orders", "stock", w, r, url.Values{"item": {item}})
}

func (s *Shop) stock(w http.ResponseWriter, r *http.Request) {
	s.clock.Sleep(7 * time.Millisecond)
	switch r.URL.Query().Get("item") {
	case "cake": // it is in the cellar
		s.clock.Sleep(1990 * time.Millisecond)
	case "eggs": // somebody drops them: the request ends without an answer
		panic(http.ErrAbortHandler)
	case "ice": // the freezer does not open, until the customer gives up
		<-r.Context().Done()
		http.Error(w, "too late", http.StatusServiceUnavailable)
		return
	}
	fmt.Fprintln(w, "here you are")
}

// ask calls the next service and hands its answer back.
func (s *Shop) ask(me, next string, w http.ResponseWriter, r *http.Request, q url.Values) {
	// The context of r goes along: when the customer gives up, all of them stop.
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, s.address[next]+"/?"+q.Encode(), nil)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if s.Forgets != me {
		obs.Pass(r.Context(), req.Header)
	}
	res, err := s.client.Do(req)
	if err != nil {
		http.Error(w, next+" did not answer", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	w.WriteHeader(res.StatusCode)
	_, _ = io.Copy(w, res.Body)
}
