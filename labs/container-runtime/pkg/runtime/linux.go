//go:build linux

package runtime

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
)

// Real is the kernel of this computer.
func Real() (Kernel, error) {
	if os.Geteuid() != 0 {
		return nil, errors.New("only root may do this: use sudo, or look at the steps with -plan")
	}
	return linux{}, nil
}

type linux struct{}

// Start runs this same program once more, with the word "init" in front. That
// program calls Container.Init (see cmd/container).
func (linux) Start(c *Container, group string) error {
	text, err := json.Marshal(c)
	if err != nil {
		return err
	}

	// Whoever ends this program with SIGTERM ends the container too. Then Run can
	// clean up, and nothing goes on alone.
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM)
	defer stop()
	cmd := exec.CommandContext(ctx, "/proc/self/exe", "init", string(text))
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	cmd.SysProcAttr = &syscall.SysProcAttr{}
	if c.Version >= 1 {
		cmd.SysProcAttr.Cloneflags = syscall.CLONE_NEWUTS | // hostname
			syscall.CLONE_NEWPID | // processes
			syscall.CLONE_NEWNS // mounts
	}
	if group != "" {
		dir, err := os.Open(group)
		if err != nil {
			return err
		}
		defer dir.Close()
		cmd.SysProcAttr.UseCgroupFD = true
		cmd.SysProcAttr.CgroupFD = int(dir.Fd())
	}
	return cmd.Run()
}

func (linux) Mkdir(dir string) error     { return os.MkdirAll(dir, 0o755) }
func (linux) RemoveAll(dir string) error { return os.RemoveAll(dir) }

func (linux) Rmdir(dir string) error {
	if err := os.Remove(dir); !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// Write does not make a new file. When memory.max is missing in a cgroup, that is
// a mistake that we want to hear about.
func (linux) Write(file, text string) error {
	f, err := os.OpenFile(file, os.O_WRONLY, 0)
	if err != nil {
		return err
	}
	_, err = f.WriteString(text)
	return errors.Join(err, f.Close())
}

func (linux) MakePrivate(dir string) error {
	return named("mount --make-rprivate", syscall.Mount("", dir, "", syscall.MS_REC|syscall.MS_PRIVATE, ""))
}

func (linux) SetHostname(name string) error {
	return named("sethostname", syscall.Sethostname([]byte(name)))
}

func (linux) MountProc(dir string) error {
	const flags = syscall.MS_NOSUID | syscall.MS_NODEV | syscall.MS_NOEXEC
	return named("mount proc", syscall.Mount("proc", dir, "proc", flags, ""))
}

func (linux) MountOverlay(layers []string, changes, work, dir string) error {
	for _, d := range []string{changes, work, dir} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return err
		}
	}
	return named("mount overlay", syscall.Mount("overlay", dir, "overlay", 0, overlayOptions(layers, changes, work)))
}

func (linux) PivotRoot(root, old string) error {
	return named("pivot_root", syscall.PivotRoot(root, old))
}

func (linux) Chdir(dir string) error { return os.Chdir(dir) }

// Unmount takes the mount away now, and cleans up when nobody uses it any more.
func (linux) Unmount(dir string) error {
	return named("umount", syscall.Unmount(dir, syscall.MNT_DETACH))
}

func (linux) Exec(command []string) error {
	os.Setenv("PATH", searchPath)
	path, err := exec.LookPath(command[0])
	if err != nil {
		return err
	}
	return named("exec "+path, syscall.Exec(path, command, environment()))
}

// named says which call went wrong: "invalid argument" alone helps nobody.
func named(call string, err error) error {
	if err == nil {
		return nil
	}
	return os.NewSyscallError(call, err)
}
