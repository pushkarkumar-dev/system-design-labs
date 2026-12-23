package ws

import (
	"crypto/sha1"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Accept is the answer to the key of a client: SHA-1 over the key and a fixed
// text from the RFC. It is no secret and protects nothing. It only shows that
// the server knows the protocol, and did not say yes by accident.
func Accept(key string) string {
	sum := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	return base64.StdEncoding.EncodeToString(sum[:])
}

// Upgrade turns an HTTP request into a WebSocket. When it returns an error, the
// client has its answer already.
func Upgrade(w http.ResponseWriter, r *http.Request) (*Conn, error) {
	key := r.Header.Get("Sec-WebSocket-Key")
	if r.Method != http.MethodGet || key == "" ||
		!has(r.Header.Get("Upgrade"), "websocket") || !has(r.Header.Get("Connection"), "upgrade") {
		http.Error(w, "this address speaks WebSocket", http.StatusBadRequest)
		return nil, errors.New("not a WebSocket request")
	}
	if r.Header.Get("Sec-WebSocket-Version") != "13" {
		w.Header().Set("Sec-WebSocket-Version", "13")
		http.Error(w, "only version 13 is spoken here", http.StatusUpgradeRequired)
		return nil, errors.New("another version of WebSocket")
	}
	hijacker, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "cannot take over this connection", http.StatusInternalServerError)
		return nil, errors.New("cannot take over the connection")
	}

	// From here on the connection is ours, and no longer HTTP.
	conn, buf, err := hijacker.Hijack()
	if err != nil {
		return nil, err
	}
	conn.SetDeadline(time.Time{}) // the time limits of the HTTP server end here
	_, err = fmt.Fprintf(conn, "HTTP/1.1 101 Switching Protocols\r\n"+
		"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n", Accept(key))
	if err != nil {
		conn.Close()
		return nil, err
	}
	// The first frames may have arrived with the request. They are in this buffer.
	return &Conn{conn: conn, in: buf.Reader}, nil
}

// has looks for one word in a header such as "keep-alive, Upgrade".
func has(header, word string) bool {
	for _, part := range strings.Split(header, ",") {
		if strings.EqualFold(strings.TrimSpace(part), word) {
			return true
		}
	}
	return false
}
