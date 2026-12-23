// Command processor sends the same nine sales through all four versions and
// prints the sums of each minute:
//
//	go run ./cmd/processor
//
// Nothing here waits for a real minute. The time comes with the events.
package main

import (
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/stream-processor/pkg/stream"
)

var settings = stream.Settings{Size: time.Minute, Step: time.Minute, Lag: 5 * time.Second}

func main() {
	dir, err := os.MkdirTemp("", "stream-processor")
	if err != nil {
		log.Fatal(err)
	}
	defer os.RemoveAll(dir)
	if err := demo(os.Stdout, filepath.Join(dir, "checkpoint.json")); err != nil {
		log.Fatal(err)
	}
}

func demo(out io.Writer, checkpoint string) error {
	fmt.Fprintln(out, "happened  arrived   value")
	for _, a := range stream.Example {
		fmt.Fprintf(out, "%s  %s  %d\n", a.Time.Format(time.TimeOnly), a.At.Format(time.TimeOnly), a.Value)
	}

	fmt.Fprintln(out, "\nv0  the minute in which a sale arrives")
	v0 := stream.NewArrivalWindows(time.Minute)
	for _, a := range stream.Example {
		show(out, v0.Add(a.Event, a.At))
	}

	fmt.Fprintln(out, "\nv1  the minute in which it happened")
	v1 := stream.NewEventWindows(time.Minute)
	for _, a := range stream.Example {
		ended, late := v1.Add(a.Event)
		show(out, ended)
		showLate(out, a.Event, late)
	}

	fmt.Fprintln(out, "\nv2  with a watermark, 5 seconds behind the newest sale")
	v2 := stream.NewWindows(settings)
	for _, a := range stream.Example {
		ended, late := v2.Add(a.Event)
		show(out, ended)
		showLate(out, a.Event, late)
	}

	fmt.Fprintln(out, "\nv2  the same, but it crashes after the fifth sale")
	v2 = stream.NewWindows(settings)
	for i, a := range stream.Example {
		if i == 5 {
			v2 = stream.NewWindows(settings) // all it knew was in memory
		}
		ended, _ := v2.Add(a.Event)
		show(out, ended)
	}

	fmt.Fprintln(out, "\nv3  the same crash, with a checkpoint")
	var tape stream.Tape
	for _, a := range stream.Example {
		tape = append(tape, a.Event)
	}
	table := &stream.Table{}
	store := stream.NewFileStore(checkpoint)
	first := stream.NewProcessor(settings, tape, store, table, 1)
	for range 5 {
		if _, err := first.Step(); err != nil {
			return err
		}
	}
	second := stream.NewProcessor(settings, tape, store, table, 1) // the first one is gone
	for more := true; more; {
		var err error
		if more, err = second.Step(); err != nil {
			return err
		}
	}
	ended, late := table.Rows()
	show(out, ended)
	for _, e := range late {
		showLate(out, e, true)
	}
	return nil
}

func show(out io.Writer, ended []stream.Result) {
	for _, r := range ended {
		fmt.Fprintf(out, "    %s to %s  %d sales, sum %d\n",
			r.Start.Format("15:04"), r.End.Format("15:04"), r.Count, r.Sum)
	}
}

func showLate(out io.Writer, e stream.Event, late bool) {
	if late {
		fmt.Fprintf(out, "    too late: %d from %s\n", e.Value, e.Time.Format(time.TimeOnly))
	}
}
