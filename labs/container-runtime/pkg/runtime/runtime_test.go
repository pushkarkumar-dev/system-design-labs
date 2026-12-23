package runtime

import (
	"bytes"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
)

// run starts a container on a toy Linux. The command is a function.
func run(t *testing.T, l *toy, version int, command func(p *process) error) (*Container, error) {
	t.Helper()
	c := New(version, "sh")
	if err := prepare(l, c); err != nil {
		t.Fatal(err)
	}
	l.programs["sh"] = command
	return c, c.Run(l.host)
}

// prepare finds the image on the disk of the toy.
func prepare(l *toy, c *Container) error {
	c.Layers = []string{"/lab/images/alpine/layer0", "/lab/images/alpine/layer1"}
	c.Dir = "/lab/containers/" + c.ID
	return nil
}

// TestTheTable lets a container do the same bad things in all four versions, and
// looks at the host. See it with: go test -v -run TestTheTable ./pkg/runtime
func TestTheTable(t *testing.T) {
	for _, event := range []struct {
		name string
		do   func(l *toy, p *process) string
		want [4]string // for v0 to v3
	}{
		{"it looks at the list of processes", func(l *toy, p *process) string {
			return strings.Join(p.ps(), ", ")
		}, [4]string{"4311 sh, 4312 sh", "1 sh", "1 sh", "1 sh"}},
		{"somebody looks at the same list on the host", func(l *toy, p *process) string {
			return strings.Join(l.host.ps(), ", ")
		}, [4]string{"4311 sh, 4312 sh", "4311 sh, 4312 sh", "4311 sh, 4312 sh", "4311 sh, 4312 sh"}},
		{"it changes the hostname. The host is now", func(l *toy, p *process) string {
			_ = p.SetHostname("hacked")
			return *l.host.hostname
		}, [4]string{"hacked", "my-computer", "my-computer", "my-computer"}},
		{"it starts 1,000 programs. So many run", func(l *toy, p *process) string {
			n := 1
			for range 1000 {
				if _, err := p.fork("copy"); err == nil {
					n++
				}
			}
			return fmt.Sprint(n)
		}, [4]string{"1001", "1001", "20", "20"}},
		{"it takes 1,000 MB of memory", func(l *toy, p *process) string {
			for range 1000 {
				if err := p.use(1); err != nil {
					return fmt.Sprintf("stopped at %d MB", p.memoryMB)
				}
			}
			return fmt.Sprintf("has %d MB", p.memoryMB)
		}, [4]string{"has 1000 MB", "has 1000 MB", "stopped at 65 MB", "stopped at 65 MB"}},
		{"it deletes every file it can find. My letter is", func(l *toy, p *process) string {
			p.deleteEverything()
			if _, err := l.host.read("/home/me/letter"); err != nil {
				return "gone"
			}
			return "still there"
		}, [4]string{"gone", "gone", "gone", "still there"}},
	} {
		row := fmt.Sprintf("%-52s", event.name)
		for version := range 4 {
			l, got := newToy(), ""
			_, _ = run(t, l, version, func(p *process) error {
				got = event.do(l, p)
				return nil
			})
			if got != event.want[version] {
				t.Errorf("%s, v%d: %q, want %q", event.name, version, got, event.want[version])
			}
			row += fmt.Sprintf("v%d: %-20s", version, got)
		}
		t.Log(row)
	}
}

// Nothing is hidden from the host. It sees the same process, with a normal
// number.
func TestTheHostSeesTheContainer(t *testing.T) {
	l := newToy()
	_, _ = run(t, l, 1, func(p *process) error {
		if inside := p.ps(); !slices.Equal(inside, []string{"1 sh"}) {
			t.Errorf("inside: %v", inside)
		}
		if outside := l.host.ps(); !slices.Equal(outside, []string{"4311 sh", "4312 sh"}) {
			t.Errorf("outside: %v", outside)
		}
		return nil
	})
}

// The hostname was made of a clock, and all containers of 100 seconds had the
// same one.
func TestEveryContainerHasItsOwnName(t *testing.T) {
	seen := map[string]bool{}
	for range 1000 {
		c := New(1, "sh")
		if len(c.ID) != 12 || seen[c.ID] {
			t.Fatalf("%q is too short, or not the first one", c.ID)
		}
		seen[c.ID] = true
	}
	l := newToy()
	c, _ := run(t, l, 1, func(p *process) error {
		if *p.hostname == "my-computer" {
			t.Error("the container has the name of the host")
		}
		return nil
	})
	if c.ID == "" {
		t.Error("no name")
	}
}

// What the image has, and what the container changes.
func TestTheImageNeverChanges(t *testing.T) {
	l := newToy()
	before := folder{l.disk, "/lab/images"}.list()
	c, err := run(t, l, 3, func(p *process) error {
		if text, _ := p.read("/etc/motd"); text != "welcome to layer 1" {
			t.Errorf("motd is %q, want the one of the highest layer", text)
		}
		if text, _ := p.read("/etc/passwd"); text != "root" {
			t.Errorf("passwd is %q, want the one of the image", text)
		}
		_ = p.write("/etc/motd", "changed")
		_ = p.write("/new", "a new file")
		_ = p.remove("/etc/passwd")
		if text, _ := p.read("/etc/motd"); text != "changed" {
			t.Errorf("motd is %q after the change", text)
		}
		if _, err := p.read("/etc/passwd"); err == nil {
			t.Error("passwd is deleted, and still there")
		}
		if got := p.ls("/"); !slices.Equal(got, []string{"bin", "etc", "new", "old", "proc"}) {
			t.Errorf("ls / says %v", got)
		}
		changes := folder{l.disk, "/lab/containers/" + *p.hostname + "/changes"}.list()
		if !slices.Equal(changes, []string{"/etc/motd", "/etc/passwd", "/new", "/old/" + keep}) {
			t.Errorf("in the folder of the container: %v", changes)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(folder{l.disk, "/lab/images"}.list(), before) || l.disk["/lab/images/alpine/layer1/etc/motd"] != "welcome to layer 1" {
		t.Error("the image has changed")
	}
	// The next container from the same image begins fresh.
	_, _ = run(t, l, 3, func(p *process) error {
		if text, _ := p.read("/etc/motd"); text != "welcome to layer 1" {
			t.Errorf("the second container of %s sees %q", c.ID, text)
		}
		return nil
	})
}

// Whatever happens in the container, nothing stays behind on the host. The old
// code kept the mount and the folder when the command failed.
func TestNothingStaysBehind(t *testing.T) {
	broken := errors.New("exit status 1")
	for version := range 4 {
		for _, want := range []error{nil, broken} {
			l := newToy()
			disk, mounts := len(l.disk), len(l.host.mounts.mounts)
			_, err := run(t, l, version, func(p *process) error {
				if version == 3 {
					_ = p.write("/tmp/file", "text")
				}
				return want
			})
			if !errors.Is(err, want) {
				t.Errorf("v%d: got %v, want %v", version, err, want)
			}
			if len(l.disk) != disk || len(l.host.mounts.mounts) != mounts || len(l.running) != 1 {
				t.Errorf("v%d: %d files, %d mounts and %d processes, before it was %d, %d and 1", version, len(l.disk), len(l.host.mounts.mounts), len(l.running), disk, mounts)
			}
			for dir := range l.groups {
				if strings.Count(dir, "/") > 4 {
					t.Errorf("v%d: the cgroup %s is still there", version, dir)
				}
			}
		}
	}
}

// Every step has a reason. Here one of them does nothing, and the damage shows.
func TestEveryStepIsNeeded(t *testing.T) {
	quiet := func(*process) error { return nil }

	t.Run("without make-rprivate the host loses its /proc", func(t *testing.T) {
		l := newToy()
		l.forget = "MakePrivate"
		_, _ = run(t, l, 1, func(p *process) error {
			if got := l.host.ps(); !slices.Equal(got, []string{"1 sh"}) {
				t.Errorf("ps on the host: %v, want only the container", got)
			}
			return nil
		})
	})
	t.Run("without make-rprivate there is no pivot_root", func(t *testing.T) {
		l := newToy()
		l.forget = "MakePrivate"
		if _, err := run(t, l, 3, quiet); !errors.Is(err, errInvalid) {
			t.Errorf("got %v", err)
		}
	})
	t.Run("without a new /proc, ps shows the host", func(t *testing.T) {
		l := newToy()
		l.forget = "MountProc"
		_, _ = run(t, l, 1, func(p *process) error {
			if got := p.ps(); len(got) != 2 {
				t.Errorf("ps in the container: %v", got)
			}
			return nil
		})
	})
	t.Run("without umount the disk of the host is in /old", func(t *testing.T) {
		l := newToy()
		_, err := run(t, l, 3, func(p *process) error {
			if got := p.ls("/old"); len(got) != 0 {
				t.Errorf("in /old: %v, want nothing", got)
			}
			return nil
		})
		if err != nil {
			t.Error(err)
		}
		l.forget = "Unmount"
		_, _ = run(t, l, 3, func(p *process) error {
			if text, _ := p.read("/old/home/me/letter"); text != "dear Ada" {
				t.Errorf("in /old: %v", p.ls("/old"))
			}
			return nil
		})
	})
	t.Run("without subtree_control there is no memory.max", func(t *testing.T) {
		l := newToy()
		l.forget = "subtree_control"
		if _, err := run(t, l, 2, quiet); !errors.Is(err, errNoFile) || !strings.Contains(err.Error(), "memory.max") {
			t.Errorf("got %v", err)
		}
	})
}

// chroot looks the same: "ls /" shows only the image. But the disk of the host is
// still there, above the new root, and root can climb out (chroot(2)).
func TestWhyNotChroot(t *testing.T) {
	climb := func(p *process) string {
		p.chroot("somewhere") // the process stands outside of its new root now
		_ = p.Chdir("../../../../../../..")
		text, _ := p.read("home/me/letter")
		return text
	}

	l := newToy()
	_, _ = run(t, l, 2, func(p *process) error {
		dir := "/lab/images/alpine/layer0"
		_ = p.Chdir(dir)
		p.chroot(dir)
		if got := p.ls("/"); !slices.Equal(got, []string{"bin", "etc", "proc"}) {
			t.Errorf("after chroot, ls / says %v", got)
		}
		if _, err := p.read("/home/me/letter"); err == nil {
			t.Error("the letter should not be visible")
		}
		if got := climb(p); got != "dear Ada" {
			t.Errorf("after chroot, the way out leads to %q", got)
		}
		return nil
	})
	_, _ = run(t, l, 3, func(p *process) error {
		if got := climb(p); got != "" {
			t.Errorf("after pivot_root, the way out leads to %q", got)
		}
		return nil
	})
}

func TestWithoutAnImageNothingRuns(t *testing.T) {
	c := New(3, "sh")
	if err := c.UseImage(t.TempDir(), "ubuntu"); err == nil {
		t.Error("there is no such image, and nobody says it")
	}
	if err := c.Run(newToy().host); err == nil {
		t.Error("version 3 runs without an image: on the files of the host")
	}
}

func TestACommandThatDoesNotExist(t *testing.T) {
	c := New(1, "nonsense")
	if err := c.Run(newToy().host); !errors.Is(err, errNoFile) {
		t.Errorf("got %v", err)
	}
}

func TestThereIsNoVersion4(t *testing.T) {
	if New(4, "sh").Run(newToy().host) == nil {
		t.Error("Run says nothing")
	}
}

// The steps of version 3, in the words of a terminal.
func TestTheStepsOnPaper(t *testing.T) {
	c := New(3, "ps", "aux")
	_ = prepare(nil, c)
	c.ID = "c0ffee123456"
	c.Dir = "/lab/containers/c0ffee123456"
	var paper bytes.Buffer
	if err := c.Run(&Paper{Out: &paper}); err != nil {
		t.Fatal(err)
	}
	want := `mkdir -p /sys/fs/cgroup/toy-containers
echo '+memory +pids +cpu' > /sys/fs/cgroup/cgroup.subtree_control
echo '+memory +pids +cpu' > /sys/fs/cgroup/toy-containers/cgroup.subtree_control
mkdir -p /sys/fs/cgroup/toy-containers/c0ffee123456
echo '67108864' > /sys/fs/cgroup/toy-containers/c0ffee123456/memory.max
echo '20' > /sys/fs/cgroup/toy-containers/c0ffee123456/pids.max
echo '50000 100000' > /sys/fs/cgroup/toy-containers/c0ffee123456/cpu.max
# the next process is born inside /sys/fs/cgroup/toy-containers/c0ffee123456
unshare --uts --pid --mount --propagation unchanged --fork sh   # new namespaces
  mount --make-rprivate /
  hostname c0ffee123456
  mount -t proc proc /proc
  mkdir -p /lab/containers/c0ffee123456/changes /lab/containers/c0ffee123456/work /lab/containers/c0ffee123456/root
  mount -t overlay overlay -o lowerdir=/lab/images/alpine/layer1:/lab/images/alpine/layer0,upperdir=/lab/containers/c0ffee123456/changes,workdir=/lab/containers/c0ffee123456/work /lab/containers/c0ffee123456/root
  mkdir -p /lab/containers/c0ffee123456/root/old
  pivot_root /lab/containers/c0ffee123456/root /lab/containers/c0ffee123456/root/old
  cd /
  umount -l /old
  mount -t proc proc /proc
  exec ps aux
rm -r /lab/containers/c0ffee123456
rmdir /sys/fs/cgroup/toy-containers/c0ffee123456
`
	if paper.String() != want {
		t.Errorf("got:\n%s", paper.String())
	}
}
