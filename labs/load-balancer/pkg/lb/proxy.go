package lb

import (
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"sync"
	"time"
)

var errNobody = errors.New("no server is left")

// Proxy is the HTTP part. It takes a request, asks the balancer for a server, and
// passes the answer on.
type Proxy struct {
	http.Handler

	mu       sync.Mutex // a Balancer is not made for several goroutines
	balancer Balancer
	network  http.RoundTripper
}

// NewProxy puts a balancer on the network. httputil.ReverseProxy from the
// standard library does what is the same for every proxy: it copies headers and
// bodies, leaves out the headers that are meant for one connection only, and
// adds X-Forwarded-For.
func NewProxy(balancer Balancer) *Proxy {
	p := &Proxy{balancer: balancer, network: &http.Transport{
		DialContext:           (&net.Dialer{Timeout: Timeout}).DialContext,
		ResponseHeaderTimeout: Timeout,
		MaxIdleConnsPerHost:   100,
		IdleConnTimeout:       time.Minute,
	}}
	p.Handler = &httputil.ReverseProxy{
		Rewrite:      func(r *httputil.ProxyRequest) { r.SetXForwarded() },
		Transport:    p,
		ErrorHandler: answerError,
	}
	return p
}

// RoundTrip gets an answer for a request. It returns only when it has a good one,
// or when there is no second try. So the client never sees the first failure.
func (p *Proxy) RoundTrip(r *http.Request) (*http.Response, error) {
	server := p.ask(p.balancer.Pick)
	if server == nil {
		return nil, errNobody
	}
	resp, how, err := p.send(r, server)
	if how != Bad || !canRepeat(r) {
		return resp, err
	}
	other := p.ask(func() *Server {
		return p.balancer.Again(server)
	})
	if other == nil {
		return resp, err
	}
	if resp != nil {
		resp.Body.Close()
	}
	resp, _, err = p.send(r, other)
	return resp, err
}

// canRepeat says whether a request may come twice. A POST may not: perhaps the
// server has carried it out, and only the answer got lost.
func canRepeat(r *http.Request) bool {
	return (r.Method == http.MethodGet || r.Method == http.MethodHead) && r.Body == nil
}

func (p *Proxy) send(r *http.Request, s *Server) (*http.Response, Result, error) {
	target, err := url.Parse(s.URL)
	if err != nil {
		p.done(s, Bad)
		return nil, Bad, err
	}
	out := r.Clone(r.Context())
	out.URL.Scheme, out.URL.Host = target.Scheme, target.Host
	resp, err := p.network.RoundTrip(out)
	how := result(r, resp, err)
	if how != Good {
		p.done(s, how)
		return resp, how, err
	}
	// The request is open until the last byte has gone to the client.
	resp.Body = &openBody{ReadCloser: resp.Body, closed: func() { p.done(s, Good) }}
	return resp, Good, nil
}

func result(r *http.Request, resp *http.Response, err error) Result {
	switch {
	case r.Context().Err() != nil:
		return Gone
	case err != nil || resp.StatusCode >= 500:
		return Bad
	}
	return Good
}

type openBody struct {
	io.ReadCloser
	once   sync.Once
	closed func()
}

func (b *openBody) Close() error {
	b.once.Do(b.closed)
	return b.ReadCloser.Close()
}

func (p *Proxy) ask(question func() *Server) *Server {
	p.mu.Lock()
	defer p.mu.Unlock()
	return question()
}

func (p *Proxy) done(s *Server, how Result) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.balancer.Done(s, how)
}

// Servers returns how the servers are doing.
func (p *Proxy) Servers() []Server {
	p.mu.Lock()
	defer p.mu.Unlock()
	var list []Server
	for _, s := range p.balancer.Servers() {
		list = append(list, *s)
	}
	return list
}

func answerError(w http.ResponseWriter, _ *http.Request, err error) {
	status := http.StatusBadGateway
	if errors.Is(err, errNobody) {
		status = http.StatusServiceUnavailable
	}
	if errors.Is(err, os.ErrDeadlineExceeded) || isTimeout(err) {
		status = http.StatusGatewayTimeout
	}
	http.Error(w, err.Error(), status)
}

func isTimeout(err error) bool {
	var timeout net.Error
	return errors.As(err, &timeout) && timeout.Timeout()
}
