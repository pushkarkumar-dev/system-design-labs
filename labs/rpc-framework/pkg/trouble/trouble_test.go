package trouble

import (
	"os"
	"strings"
	"testing"
	"time"
)

func TestMain(m *testing.M) {
	ServeIfChild()
	os.Exit(m.Run())
}

// Something that is blocked never comes, so a short wait shows it. Something
// that must come gets much more time than it needs, also on a busy machine.
const short, long = 100 * time.Millisecond, 20 * time.Second

func patience(comes bool) time.Duration {
	if comes {
		return long
	}
	return short
}

func TestLumps(t *testing.T) {
	for _, v := range Versions {
		if got := Lumps(v, 4096); got != "3 tea" {
			t.Errorf("%s, a normal connection: %q", v.Name, got)
		}
		for _, size := range []int{10, 1} {
			got := Lumps(v, size)
			if v.Name == "v0" && !strings.Contains(got, "unexpected end of JSON input") {
				t.Errorf("v0, lumps of %d bytes: %q", size, got)
			}
			if v.Name != "v0" && got != "3 tea" {
				t.Errorf("%s, lumps of %d bytes: %q", v.Name, size, got)
			}
		}
	}
}

func TestASlowCallFirst(t *testing.T) {
	want := map[string]string{"v0": "waits", "v1": "waits", "v2": "comes first", "v3": "comes first"}
	for _, v := range Versions {
		if got := SlowFirst(v, patience(want[v.Name] == "comes first")); got != want[v.Name] {
			t.Errorf("%s: the quick call %s", v.Name, got)
		}
	}
}

func TestACallerGivesUp(t *testing.T) {
	want := map[string]string{"v0": "works on", "v1": "works on", "v2": "works on", "v3": "stops"}
	for _, v := range Versions {
		server, next := GiveUp(v, patience(want[v.Name] == "stops"))
		if server != want[v.Name] {
			t.Errorf("%s: the server %s", v.Name, server)
		}
		switch v.Name {
		case "v0": // one read may bring the late reply alone, or both replies in one lump
			if next == "5 milk" {
				t.Errorf("v0: the next caller got the right answer")
			}
		case "v1": // the late reply of the call before: 20 is the count of everything
			if next != "20 milk" {
				t.Errorf("v1: the next caller got %q", next)
			}
		default:
			if next != "5 milk" {
				t.Errorf("%s: the next caller got %q", v.Name, next)
			}
		}
	}
}

func TestAFunctionPanics(t *testing.T) {
	for _, v := range Versions {
		caller, other := Panic(v)
		if v.Name == "v3" {
			if !strings.Contains(caller, "panic: runtime error: index out of range [7]") || other != "3 tea" {
				t.Errorf("v3: the caller got %q, the other one %q", caller, other)
			}
			continue
		}
		if strings.Contains(caller, "panic") || !strings.HasPrefix(other, "error") {
			t.Errorf("%s: the caller got %q, the other one %q", v.Name, caller, other)
		}
	}
}
