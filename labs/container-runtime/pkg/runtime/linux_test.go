//go:build linux

package runtime

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
)

// These tests use the real kernel. They need Linux and root:
//
//	go test -exec sudo -v -run TestReal ./pkg/runtime
//
// Go builds as you, and only the finished test program runs as root.
//
// Version 3 also needs an image: run get-image.sh first.

// TestMain: the container is this test program, started once more. So it has to
// look first what it is: the half inside, or the tests.
func TestMain(m *testing.M) {
	if len(os.Args) == 3 && os.Args[1] == "init" {
		var c Container
		err := json.Unmarshal([]byte(os.Args[2]), &c)
		if err == nil {
			err = c.Init(linux{}) // comes back only when something is wrong
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(126)
	}
	os.Exit(m.Run())
}

// output runs a command in a real container and returns what it prints.
func output(t *testing.T, version int, command string) string {
	t.Helper()
	kernel, err := Real()
	if err != nil {
		t.Skip(err)
	}
	c := New(version, "sh", "-c", command)
	if version == 3 {
		if err := c.UseImage("../..", "alpine"); err != nil {
			t.Skip(err)
		}
	}
	file, err := os.CreateTemp(t.TempDir(), "output")
	if err != nil {
		t.Fatal(err)
	}
	screen := os.Stdout
	os.Stdout = file
	err = c.Run(kernel)
	os.Stdout = screen
	if err != nil {
		t.Fatalf("v%d: %v", version, err)
	}
	text, err := os.ReadFile(file.Name())
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(string(text))
}

func TestRealWalls(t *testing.T) {
	host, err := exec.Command("hostname").Output()
	if err != nil {
		t.Skip(err)
	}
	for version := range 4 {
		number := output(t, version, "echo $$")
		if (number == "1") != (version >= 1) {
			t.Errorf("v%d: the command has number %s", version, number)
		}
		name := output(t, version, "hostname")
		if (name != strings.TrimSpace(string(host))) != (version >= 1) {
			t.Errorf("v%d: the hostname is %s", version, name)
		}
		group := output(t, version, "cat /proc/self/cgroup")
		if strings.Contains(group, "/toy-containers/") != (version >= 2) {
			t.Errorf("v%d: the cgroup is %s", version, group)
		}
		_, err := os.Stat("/etc/alpine-release")
		files := output(t, version, "ls /etc/alpine-release 2>/dev/null || true")
		if err != nil && (files != "") != (version == 3) {
			t.Errorf("v%d: ls says %q", version, files)
		}
	}
}
