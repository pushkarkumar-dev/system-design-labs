package runtime

import (
	"fmt"
	"strconv"
)

const switchOn = "+memory +pids +cpu"

// v2 sets limits. A cgroup is a folder: whoever makes one in /sys/fs/cgroup finds
// files in it, and writing a number into them is a limit for all its processes.
//
// But a folder has the file memory.max only when the folder above it has switched
// memory on for its children. Nothing is switched on by itself.
func (c *Container) limit(k *Steps) (group string) {
	all := "/sys/fs/cgroup"
	ours := all + "/toy-containers"
	mine := ours + "/" + c.ID

	k.Mkdir(ours)
	k.Write(all+"/cgroup.subtree_control", switchOn)
	k.Write(ours+"/cgroup.subtree_control", switchOn)

	k.Mkdir(mine)
	k.Write(mine+"/memory.max", c.Limits.memory())
	k.Write(mine+"/pids.max", c.Limits.pids())
	k.Write(mine+"/cpu.max", c.Limits.cpu())
	return mine
}

func (l Limits) memory() string { return strconv.Itoa(l.MemoryMB * 1024 * 1024) } // bytes
func (l Limits) pids() string   { return strconv.Itoa(l.Processes) }

// cpu: so many microseconds of work in every tenth of a second.
func (l Limits) cpu() string { return fmt.Sprintf("%d 100000", int(l.CPUs*100_000)) }
