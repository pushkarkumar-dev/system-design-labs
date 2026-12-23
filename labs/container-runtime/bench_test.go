//go:build linux

package bench_test

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/container-runtime/pkg/runtime"
)

func TestMain(m *testing.M) {
	if len(os.Args) == 3 && os.Args[1] == "init" { // the half inside is this program, started once more
		var c runtime.Container
		if err := json.Unmarshal([]byte(os.Args[2]), &c); err != nil {
			panic(err)
		}
		kernel, err := runtime.Real()
		if err == nil {
			err = c.Init(kernel)
		}
		panic(err)
	}
	os.Exit(m.Run())
}

// From the request to the end of a command that does nothing, for each version.
// It needs root, and the image for version 3.
func BenchmarkStart(b *testing.B) {
	kernel, err := runtime.Real()
	if err != nil {
		b.Skip(err)
	}
	for version := range 4 {
		b.Run(fmt.Sprint("v", version), func(b *testing.B) {
			for range b.N {
				c := runtime.New(version, "true")
				if version == 3 {
					if err := c.UseImage(".", "alpine"); err != nil {
						b.Skip(err)
					}
				}
				if err := c.Run(kernel); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
