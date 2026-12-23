package cicd

import "context"

// Parallel is version 1: a step starts as soon as everything that it needs is
// done, and a worker is free.
//
// It is as fast as the longest chain of needs. But every push builds
// everything again, also what nobody has changed.
type Parallel struct {
	exec    Exec
	workers int
}

func NewParallel(exec Exec, workers int) *Parallel {
	return &Parallel{exec: exec, workers: max(workers, 1)}
}

func (v *Parallel) Run(ctx context.Context, p Pipeline) (Report, error) {
	waiting, err := TopoSort(p.Steps)
	if err != nil {
		return Report{}, err
	}
	ctx, stopAll := context.WithCancel(ctx)
	defer stopAll()

	report := newReport(p)
	finished := make(chan Result)
	running := 0
	for {
		for running < v.workers {
			step, ok := report.next(&waiting)
			if !ok {
				break // the others wait for a step that is running
			}
			needs := report.outputs(step.Needs)
			running++
			go func() {
				finished <- v.exec(ctx, step, needs)
			}()
		}
		if running == 0 {
			return report, nil // what still waits is skipped
		}
		report.add(<-finished)
		running--
		if report.Status == Failed {
			stopAll() // the result of the others is not needed
		}
	}
}
