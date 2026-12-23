package runtime

import (
	"fmt"
	"io"
	"strings"
)

// Paper is a kernel that does nothing. It writes down every request in the words
// of a terminal. So the steps can be read on every computer, without root.
type Paper struct {
	Out    io.Writer
	inside bool
}

func (p *Paper) say(format string, words ...any) error {
	if p.inside {
		format = "  " + format
	}
	_, err := fmt.Fprintf(p.Out, format+"\n", words...)
	return err
}

func (p *Paper) Start(c *Container, group string) error {
	if group != "" {
		p.say("# the next process is born inside %s", group)
	}
	if c.Version >= 1 {
		p.say("unshare --uts --pid --mount --propagation unchanged --fork sh   # new namespaces")
	} else {
		p.say("sh   # a normal process")
	}
	inside := *p
	inside.inside = true
	return c.Init(&inside)
}

func (p *Paper) Mkdir(dir string) error        { return p.say("mkdir -p %s", dir) }
func (p *Paper) Write(file, text string) error { return p.say("echo '%s' > %s", text, file) }
func (p *Paper) MakePrivate(dir string) error  { return p.say("mount --make-rprivate %s", dir) }
func (p *Paper) SetHostname(name string) error { return p.say("hostname %s", name) }
func (p *Paper) MountProc(dir string) error    { return p.say("mount -t proc proc %s", dir) }
func (p *Paper) PivotRoot(root, old string) error {
	return p.say("pivot_root %s %s", root, old)
}
func (p *Paper) Chdir(dir string) error   { return p.say("cd %s", dir) }
func (p *Paper) Unmount(dir string) error { return p.say("umount -l %s", dir) }
func (p *Paper) Exec(command []string) error {
	return p.say("exec %s", strings.Join(command, " "))
}

func (p *Paper) Rmdir(dir string) error     { return p.say("rmdir %s", dir) }
func (p *Paper) RemoveAll(dir string) error { return p.say("rm -r %s", dir) }

func (p *Paper) MountOverlay(layers []string, changes, work, dir string) error {
	p.say("mkdir -p %s %s %s", changes, work, dir)
	return p.say("mount -t overlay overlay -o %s %s", overlayOptions(layers, changes, work), dir)
}

// overlayOptions: the kernel wants the highest layer first.
func overlayOptions(layers []string, changes, work string) string {
	lower := ""
	for _, layer := range layers {
		lower = ":" + layer + lower
	}
	return fmt.Sprintf("lowerdir=%s,upperdir=%s,workdir=%s", strings.TrimPrefix(lower, ":"), changes, work)
}
