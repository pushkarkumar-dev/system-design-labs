package runtime

// Kernel is what this lab wants from Linux.
type Kernel interface {
	Mkdir(dir string) error        // and the folders above it
	Write(file, text string) error // into a file that is there already
	Rmdir(dir string) error        // only when it is empty
	RemoveAll(dir string) error    // and everything in it

	// Start begins a new process that runs c.Init, and waits for its end. From
	// version 1 on, the process gets new namespaces. With a group it is born
	// inside that cgroup, so there is no moment without limits.
	Start(c *Container, group string) error

	MakePrivate(dir string) error
	SetHostname(name string) error
	MountProc(dir string) error
	MountOverlay(layers []string, changes, work, dir string) error
	PivotRoot(root, old string) error
	Chdir(dir string) error
	Unmount(dir string) error
	Exec(command []string) error // the process becomes this command
}

// Steps asks the kernel for one thing after the other. After the first mistake
// it does nothing any more: with half a wall, the command must not start.
type Steps struct {
	kernel Kernel
	err    error
}

func (s *Steps) Err() error { return s.err }

func (s *Steps) do(step func() error) {
	if s.err == nil {
		s.err = step()
	}
}

func (s *Steps) Mkdir(dir string)        { s.do(func() error { return s.kernel.Mkdir(dir) }) }
func (s *Steps) Write(file, text string) { s.do(func() error { return s.kernel.Write(file, text) }) }
func (s *Steps) MakePrivate(dir string)  { s.do(func() error { return s.kernel.MakePrivate(dir) }) }
func (s *Steps) SetHostname(name string) { s.do(func() error { return s.kernel.SetHostname(name) }) }
func (s *Steps) MountProc(dir string)    { s.do(func() error { return s.kernel.MountProc(dir) }) }
func (s *Steps) PivotRoot(r, old string) { s.do(func() error { return s.kernel.PivotRoot(r, old) }) }
func (s *Steps) Chdir(dir string)        { s.do(func() error { return s.kernel.Chdir(dir) }) }
func (s *Steps) Unmount(dir string)      { s.do(func() error { return s.kernel.Unmount(dir) }) }
func (s *Steps) Exec(command []string)   { s.do(func() error { return s.kernel.Exec(command) }) }
func (s *Steps) Start(c *Container, group string) {
	s.do(func() error { return s.kernel.Start(c, group) })
}
func (s *Steps) MountOverlay(layers []string, changes, work, dir string) {
	s.do(func() error { return s.kernel.MountOverlay(layers, changes, work, dir) })
}
