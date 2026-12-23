package dns

import (
	"math/rand"
	"strings"
	"testing"
)

// A real name server writes "www.example.com" once and points to it after that.
// This is such a reply: www is an alias of web, and web has an address.
var reply = []byte{
	0x12, 0x34, 0x84, 0x00, 0, 1, 0, 2, 0, 0, 0, 0,
	3, 'w', 'w', 'w', 7, 'E', 'x', 'a', 'm', 'p', 'l', 'e', 3, 'c', 'o', 'm', 0, 0, 1, 0, 1,
	0xC0, 12, 0, 5, 0, 1, 0, 0, 1, 44, 0, 6, 3, 'w', 'e', 'b', 0xC0, 16, // web + the rest from byte 16
	0xC0, 45, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 192, 0, 2, 80,
}

func TestParse(t *testing.T) {
	m, err := Parse(reply)
	if err != nil {
		t.Fatal(err)
	}
	if m.ID != 0x1234 || m.Flags != Reply|Authoritative || m.Question != (Question{"www.example.com.", A}) {
		t.Errorf("%+v", m)
	}
	alias, address := m.Answer[0], m.Answer[1]
	if alias.Name != "www.example.com." || alias.String() != "web.example.com." || alias.TTL != 300 {
		t.Errorf("alias: %+v %s", alias, alias)
	}
	if address.Name != "web.example.com." || address.String() != "192.0.2.80" || address.TTL != 60 {
		t.Errorf("address: %+v %s", address, address)
	}
	// A note of 4 bytes must not keep the whole packet in memory.
	if cap(address.Data) > 16 {
		t.Errorf("4 bytes of address hold %d bytes", cap(address.Data))
	}
	again, err := Parse(m.Pack())
	if err != nil || again.Answer[0].String() != "web.example.com." || again.Answer[1].Name != "web.example.com." {
		t.Errorf("written and read again: %+v, %v", again, err)
	}
}

func TestParseRefuses(t *testing.T) {
	header := string(reply[:4]) + "\x00\x01\x00\x00\x00\x00\x00\x00"
	for what, question := range map[string]string{
		"a pointer to itself":         "\xC0\x0C\x00\x01\x00\x01",
		"a pointer forward":           "\xC0\x12\x00\x01\x00\x01\x03www\x00",
		"a dot inside a label":        "\x08www.bank\x04test\x00\x00\x01\x00\x01",
		"a zero inside a label":       "\x04www\x00\x04test\x00\x00\x01\x00\x01",
		"a label of 64 letters":       "\x40" + strings.Repeat("a", 64) + "\x00\x00\x01\x00\x01",
		"a name of 260 letters":       strings.Repeat("\x33"+strings.Repeat("a", 51), 5) + "\x00\x00\x01\x00\x01",
		"a class that is not ours":    "\x03www\x00\x00\x01\x00\x03",
		"a packet that ends too soon": "\x03ww",
	} {
		if m, err := Parse([]byte(header + question)); err == nil {
			t.Errorf("%s: read as %+v", what, m.Question)
		}
	}
}

// Anybody can send us a packet. Whatever is in it, we must not fall over.
func TestParseSurvivesAnything(t *testing.T) {
	random := rand.New(rand.NewSource(1))
	for range 200_000 {
		packet := append([]byte{}, reply[:random.Intn(len(reply)+1)]...)
		for range random.Intn(4) {
			if len(packet) > 0 {
				packet[random.Intn(len(packet))] = byte(random.Intn(256))
			}
		}
		if m, err := Parse(packet); err == nil {
			m.finding()
			m.referral(".")
			m.Pack()
		}
	}
}

func TestNewQuestion(t *testing.T) {
	for typed, want := range map[string]string{
		"www.Example.com":              "www.example.com.",
		"www.example.com.":             "www.example.com.",
		".":                            ".",
		"":                             ".",
		"www..com":                     "",
		"with space.com":               "",
		strings.Repeat("a", 64) + ".x": "",
		strings.Repeat("a.", 128):      "",
	} {
		q, err := NewQuestion(typed, A)
		if q.Name != want || (err == nil) != (want != "") {
			t.Errorf("%q: %q %v", typed, q.Name, err)
		}
	}
}
