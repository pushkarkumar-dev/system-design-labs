//go:build !linux

package runtime

import (
	"errors"
	"runtime"
)

// Real is the kernel of this computer. This one has no namespaces and no cgroups.
func Real() (Kernel, error) {
	return nil, errors.New("containers need the kernel of Linux, and this is " + runtime.GOOS + ". Look at the steps with -plan")
}
