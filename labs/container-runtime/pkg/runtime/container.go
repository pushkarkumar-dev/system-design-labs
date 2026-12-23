package runtime

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// Container is a command and the walls around it.
type Container struct {
	ID      string // twelve random letters. Inside, this is the hostname
	Command []string
	Version int // how many walls: 0, 1, 2 or 3

	Limits Limits   // from version 2 on
	Layers []string // from version 3 on: the folders of the image, the lowest first
	Dir    string   // from version 3 on: a folder for this container alone
}

// Limits is how much a container may use.
type Limits struct {
	MemoryMB  int
	Processes int // threads count too, and the half inside needs about ten
	CPUs      float64
}

func New(version int, command ...string) *Container {
	id := make([]byte, 6)
	rand.Read(id)
	return &Container{
		ID:      hex.EncodeToString(id),
		Command: command,
		Version: version,
		Limits:  Limits{MemoryMB: 64, Processes: 20, CPUs: 0.5},
	}
}

// UseImage takes the layers from images/<name>, and a new folder for what the
// container changes. Without an image there is no container: the command would
// run on the files of the host.
func (c *Container) UseImage(home, name string) error {
	layers, err := filepath.Glob(filepath.Join(home, "images", name, "layer*"))
	if err != nil {
		return err
	}
	if len(layers) == 0 {
		return fmt.Errorf("there is no image %s/images/%s with layers in it (see get-image.sh)", home, name)
	}
	c.Layers = layers // Glob sorts them: layer0, layer1, ...
	c.Dir = filepath.Join(home, "containers", c.ID)
	return nil
}

// Run starts the container and waits until it ends. This is the half outside.
func (c *Container) Run(kernel Kernel) (err error) {
	if c.Version < 0 || c.Version > 3 {
		return fmt.Errorf("there is no version %d", c.Version)
	}
	if c.Version == 3 && len(c.Layers) == 0 {
		return errors.New("version 3 needs an image")
	}
	k := &Steps{kernel: kernel}
	group := ""
	if c.Version >= 2 {
		group = c.limit(k)
		defer func() { err = errors.Join(err, kernel.Rmdir(group)) }()
	}
	if c.Version >= 3 {
		defer func() { err = errors.Join(err, kernel.RemoveAll(c.Dir)) }()
	}
	k.Start(c, group)
	return k.Err()
}

// Init is the half inside. The new process begins here, puts up its walls, and
// then becomes the command.
func (c *Container) Init(kernel Kernel) error {
	k := &Steps{kernel: kernel}
	if c.Version >= 1 {
		c.hideTheHost(k)
	}
	if c.Version >= 3 {
		c.changeTheDisk(k)
	}
	k.Exec(c.Command)
	return k.Err()
}

const searchPath = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

// environment is what the command gets, and nothing else. There may be passwords
// in the environment of the host.
func environment() []string {
	return []string{
		"PATH=" + searchPath,
		"HOME=/root",
		"TERM=" + os.Getenv("TERM"),
	}
}
