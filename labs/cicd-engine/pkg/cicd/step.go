package cicd

import (
	"context"
	"slices"
)

// Step is one piece of work, for example: build and test the cart.
//
// It runs in an empty folder of its own. The command sees its files, its env
// and, in needs/<name>, the results of the steps that it needs. The variables of
// this machine are hidden from it, except PATH, because v2 could not know when
// they change. A command that wants HOME gets it in Env.
type Step struct {
	Name      string            `json:"name"`
	Command   string            `json:"command"` // for sh
	Env       map[string]string `json:"env,omitempty"`
	Files     map[string]string `json:"files,omitempty"` // name → content
	Needs     []string          `json:"needs,omitempty"`
	TimeoutMs int               `json:"timeout_ms,omitempty"` // 0: no limit
}

// Pipeline is a list of steps. The needs make it a graph.
type Pipeline struct {
	Name  string `json:"name"`
	Steps []Step `json:"steps"`
}

// Status says how a step, or a whole run, ended.
type Status string

const (
	Passed    Status = "passed"
	Failed    Status = "failed"
	Cancelled Status = "cancelled" // stopped, because another step failed or the caller left
	Skipped   Status = "skipped"   // never started
)

// Result is what a step leaves behind.
type Result struct {
	Step   string `json:"step"`
	Status Status `json:"status"`
	Cached bool   `json:"cached,omitempty"` // it is from an old run

	// Output is what the command printed. It is the thing that was built: the
	// steps that need it find it as a file.
	Output string `json:"output,omitempty"`
	Log    string `json:"log,omitempty"`  // what it wrote to stderr
	Exit   int    `json:"exit,omitempty"` // -1: it was killed, or did not start
	Ms     int64  `json:"ms"`             // how long it took
}

// Report is what a run leaves behind: one result for every step, in the order
// of the pipeline.
type Report struct {
	Pipeline string   `json:"pipeline"`
	Status   Status   `json:"status"`
	Steps    []Result `json:"steps"`
}

// Exec runs one step. needs has the results of the steps that it needs.
type Exec func(ctx context.Context, step Step, needs map[string]string) Result

// Engine is one version of the engine.
type Engine interface {
	Run(ctx context.Context, p Pipeline) (Report, error)
}

// newReport starts with every step skipped. A step that runs overwrites it.
func newReport(p Pipeline) Report {
	r := Report{Pipeline: p.Name, Status: Passed}
	for _, step := range p.Steps {
		r.Steps = append(r.Steps, Result{Step: step.Name, Status: Skipped})
	}
	return r
}

func (r *Report) add(result Result) {
	*r.find(result.Step) = result
	switch result.Status {
	case Failed:
		r.Status = Failed
	case Cancelled:
		if r.Status == Passed {
			r.Status = Cancelled
		}
	}
}

func (r *Report) find(step string) *Result {
	for i := range r.Steps {
		if r.Steps[i].Step == step {
			return &r.Steps[i]
		}
	}
	return nil
}

// next takes the first step out of waiting that can start now.
func (r *Report) next(waiting *[]Step) (step Step, ok bool) {
	i := slices.IndexFunc(*waiting, r.ready)
	if i < 0 || r.Status != Passed {
		return Step{}, false
	}
	step = (*waiting)[i]
	*waiting = slices.Delete(*waiting, i, i+1)
	return step, true
}

// ready says whether everything that a step needs has passed.
func (r *Report) ready(step Step) bool {
	for _, need := range step.Needs {
		if r.find(need).Status != Passed {
			return false
		}
	}
	return true
}

// outputs collects the results that a step needs.
func (r *Report) outputs(needs []string) map[string]string {
	all := map[string]string{}
	for _, need := range needs {
		all[need] = r.find(need).Output
	}
	return all
}
