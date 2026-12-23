package cicd

import "context"

// Sequential is version 0: one step after the other.
//
// It is right, and slow: the icons wait until the tests of the shop are done,
// although they have nothing to do with each other.
type Sequential struct {
	exec Exec
}

func NewSequential(exec Exec) *Sequential {
	return &Sequential{exec: exec}
}

func (v *Sequential) Run(ctx context.Context, p Pipeline) (Report, error) {
	order, err := TopoSort(p.Steps)
	if err != nil {
		return Report{}, err
	}
	report := newReport(p)
	for _, step := range order {
		needs := report.outputs(step.Needs)
		report.add(v.exec(ctx, step, needs))
		if report.Status != Passed {
			break // the rest is skipped
		}
	}
	return report, nil
}
