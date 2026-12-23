package v3

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/http-server/pkg/http1"
)

// Limits is what one request may take.
type Limits struct {
	Idle     time.Duration // between two requests
	HeadTime time.Duration // for the first line and all headers together
	HeadSize int
	BodyTime time.Duration
	BodySize int
}

var Default = Limits{
	Idle:     5 * time.Second,
	HeadTime: 5 * time.Second,
	HeadSize: 16 << 10,
	BodyTime: 30 * time.Second,
	BodySize: 1 << 20,
}

// Refusal is the status for a request that breaks a rule.
type Refusal int

func (r Refusal) Error() string { return http.StatusText(int(r)) }

// Reader takes requests from a client that nobody trusts.
type Reader struct {
	conn   net.Conn
	in     *bufio.Reader
	limits Limits
	wait   time.Duration // how long the client has for what it sends now
	end    time.Time     // and when that time is over
}

func NewReader(conn net.Conn, limits Limits) *Reader {
	r := &Reader{conn: conn, limits: limits}
	r.in = bufio.NewReader(clocked{r})
	return r
}

// clocked reads from the connection, and first tells it when to give up. So the
// clock is looked at every time something comes from the network.
type clocked struct{ r *Reader }

func (c clocked) Read(p []byte) (int, error) {
	r := c.r
	if r.wait > 0 {
		r.conn.SetReadDeadline(r.end) // the end stays, however often we read
	}
	return r.conn.Read(p)
}

// clock starts the time for the head, or for the body.
func (r *Reader) clock(wait time.Duration) {
	r.wait, r.end = wait, time.Now().Add(wait)
}

// Next takes the next request. When none comes, or when ctx ends before one has
// begun, it gives io.EOF.
func (r *Reader) Next(ctx context.Context) (*http1.Request, error) {
	if !r.begins(ctx) {
		return nil, io.EOF
	}
	r.clock(r.limits.HeadTime) // once, for the whole head
	req, err := r.head()
	if err != nil {
		return nil, err
	}
	r.clock(r.limits.BodyTime)
	req.Body, err = r.body(req)
	return req, err
}

// begins waits for the first byte of a request. The end of ctx wakes it up, and
// touches nothing that has begun.
func (r *Reader) begins(ctx context.Context) bool {
	r.wait = 0 // no request yet, so no clock for one
	r.conn.SetReadDeadline(time.Now().Add(r.limits.Idle))
	long := time.Unix(1, 0) // long ago: a read that waits ends right away
	forget := context.AfterFunc(ctx, func() { r.conn.SetReadDeadline(long) })
	_, err := r.in.Peek(1)
	return forget() && err == nil
}

var methods = []string{"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}

func (r *Reader) head() (*http1.Request, error) {
	left := r.limits.HeadSize
	first, err := r.line(left, http.StatusRequestURITooLong)
	if err != nil {
		return nil, err
	}
	left -= len(first) + 2

	parts := strings.Split(first, " ")
	if len(parts) != 3 {
		return nil, Refusal(http.StatusBadRequest)
	}
	req := &http1.Request{Method: parts[0], Path: parts[1], Version: parts[2], Header: map[string]string{}}
	if !slices.Contains(methods, req.Method) {
		return nil, Refusal(http.StatusNotImplemented)
	}
	if req.Version != "HTTP/1.1" && req.Version != "HTTP/1.0" {
		return nil, Refusal(http.StatusHTTPVersionNotSupported)
	}

	for {
		line, err := r.line(left, http.StatusRequestHeaderFieldsTooLarge)
		if err != nil {
			return nil, err
		}
		if line == "" { // the blank line
			break
		}
		left -= len(line) + 2
		name, value, ok := strings.Cut(line, ":")
		if !ok || !isName(name) {
			return nil, Refusal(http.StatusBadRequest)
		}
		name = strings.ToLower(name)
		value = strings.TrimSpace(value)
		value = joined(req.Header, name, value)
		req.Header[name] = value
	}

	host, ok := req.Header["host"]
	if !ok && req.Version == "HTTP/1.1" || strings.Contains(host, ",") {
		return nil, Refusal(http.StatusBadRequest)
	}
	return req, nil
}

// joined is the value of a header. A header that was there before keeps its old
// value in front: "4, 9". So a second length or a second Host is noticed.
func joined(header map[string]string, name, value string) string {
	before, twice := header[name]
	if !twice {
		return value
	}
	return before + ", " + value
}

// body reads the body. A client can say where it ends in two ways: with a
// length, or in chunks that have a length each.
//
// Nobody may do both. If a proxy in front of us believed the one and we the
// other, we would not agree where the next request starts. Somebody could hide
// one there that the proxy never saw.
func (r *Reader) body(req *http1.Request) ([]byte, error) {
	length, hasLength := req.Header["content-length"]
	coding, hasCoding := req.Header["transfer-encoding"]
	switch {
	case hasLength && hasCoding, hasCoding && req.Version == "HTTP/1.0":
		return nil, Refusal(http.StatusBadRequest)
	case hasLength:
		return r.exactly(length)
	case hasCoding && strings.EqualFold(coding, "chunked"):
		return r.chunks()
	case hasCoding:
		return nil, Refusal(http.StatusNotImplemented)
	}
	return nil, nil // no length, no body
}

func (r *Reader) exactly(length string) ([]byte, error) {
	// ParseUint takes digits only. Atoi would take "+5" as well, and a proxy
	// may read that in another way.
	size, err := strconv.ParseUint(length, 10, 64)
	if err != nil && !errors.Is(err, strconv.ErrRange) {
		return nil, Refusal(http.StatusBadRequest)
	}
	if size > uint64(r.limits.BodySize) {
		return nil, Refusal(http.StatusRequestEntityTooLarge)
	}
	body := make([]byte, size)
	_, err = io.ReadFull(r.in, body)
	return body, err
}

// chunks reads "5\r\nhello\r\n", again and again, until one has the length 0.
// The lengths are hexadecimal.
func (r *Reader) chunks() ([]byte, error) {
	var body []byte
	for {
		line, err := r.line(1024, http.StatusBadRequest)
		if err != nil {
			return nil, err
		}
		length, _, _ := strings.Cut(line, ";")
		size, err := strconv.ParseUint(length, 16, 32)
		if err != nil {
			return nil, Refusal(http.StatusBadRequest)
		}
		if size == 0 {
			break
		}
		if len(body)+int(size) > r.limits.BodySize {
			return nil, Refusal(http.StatusRequestEntityTooLarge)
		}
		chunk := make([]byte, size+2) // and the end of the line
		if _, err := io.ReadFull(r.in, chunk); err != nil {
			return nil, err
		}
		if string(chunk[size:]) != "\r\n" {
			return nil, Refusal(http.StatusBadRequest)
		}
		body = append(body, chunk[:size]...)
	}
	for left := r.limits.HeadSize; ; { // more headers may come behind the body
		line, err := r.line(left, http.StatusRequestHeaderFieldsTooLarge)
		if err != nil || line == "" {
			return body, err
		}
		left -= len(line) + 2
	}
}

// line reads up to the end of a line, but not more than `limit` bytes. Without a
// limit, one line that never ends would fill the memory.
func (r *Reader) line(limit int, tooLong Refusal) (string, error) {
	var line []byte
	for {
		piece, err := r.in.ReadSlice('\n')
		line = append(line, piece...)
		if len(line) > limit {
			return "", tooLong
		}
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		if err != nil {
			return "", err
		}
		text, ok := strings.CutSuffix(string(line), "\r\n")
		if !ok || strings.ContainsFunc(text, isControl) {
			return "", Refusal(http.StatusBadRequest)
		}
		return text, nil
	}
}

func isControl(r rune) bool { return r < ' ' && r != '\t' || r == 0x7F }

// isName: a header name has letters, digits and a few signs. A blank before the
// colon is not allowed, and a line that starts with a blank isn't either: some
// servers read those lines in another way than others.
func isName(name string) bool {
	return name != "" && !strings.ContainsFunc(name, func(r rune) bool {
		letter := r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9'
		return !letter && !strings.ContainsRune("!#$%&'*+-.^_`|~", r)
	})
}
