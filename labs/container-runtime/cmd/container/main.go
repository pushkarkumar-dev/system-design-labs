// Command container runs a command in a container. It needs Linux and root.
//
//	go build ./cmd/container
//	./get-image.sh
//	sudo ./container run alpine sh
//
// On every other computer it can show the steps:
//
//	go run ./cmd/container run -plan alpine sh
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"os/signal"

	"github.com/pushkar1005/system-design-labs/labs/container-runtime/pkg/runtime"
)

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	var err error
	switch os.Args[1] {
	case "run":
		err = run(os.Args[2:])
	case "init": // runtime starts this program once more, for the half inside
		err = inside(os.Args[2])
	default:
		usage()
	}
	var ended *exec.ExitError
	if errors.As(err, &ended) {
		os.Exit(ended.ExitCode()) // the command has said what is wrong
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "container:", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: container run [-version 3] [-plan] [-memory 64] [-processes 20] [-cpus 0.5] IMAGE COMMAND...")
	os.Exit(2)
}

func run(args []string) error {
	c := runtime.New(3)
	flags := flag.NewFlagSet("run", flag.ExitOnError)
	flags.IntVar(&c.Version, "version", 3, "0: no wall, 1: namespaces, 2: and limits, 3: and its own files")
	plan := flags.Bool("plan", false, "only write down the steps")
	home := flags.String("home", ".", "the folder with images/")
	flags.IntVar(&c.Limits.MemoryMB, "memory", c.Limits.MemoryMB, "megabytes")
	flags.IntVar(&c.Limits.Processes, "processes", c.Limits.Processes, "how many at the same time")
	flags.Float64Var(&c.Limits.CPUs, "cpus", c.Limits.CPUs, "0.5 is half of one")
	flags.Parse(args)
	if flags.NArg() < 2 {
		usage()
	}
	image := flags.Arg(0)
	c.Command = flags.Args()[1:]

	if *plan {
		c.Dir = "containers/" + c.ID
		c.Layers = []string{"images/" + image + "/layer0"}
		return c.Run(&runtime.Paper{Out: os.Stdout})
	}
	kernel, err := runtime.Real()
	if err != nil {
		return err
	}
	if c.Version == 3 {
		dir, err := os.Getwd()
		if err != nil {
			return err
		}
		if *home == "." {
			*home = dir
		}
		if err := c.UseImage(*home, image); err != nil {
			return err
		}
	}
	signal.Notify(make(chan os.Signal, 1), os.Interrupt) // Ctrl-C is for the command in the container
	return c.Run(kernel)
}

func inside(text string) error {
	var c runtime.Container
	if err := json.Unmarshal([]byte(text), &c); err != nil {
		return err
	}
	kernel, err := runtime.Real()
	if err != nil {
		return err
	}
	return c.Init(kernel)
}
