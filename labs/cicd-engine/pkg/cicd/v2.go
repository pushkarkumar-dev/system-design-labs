package cicd

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"maps"
	"slices"
	"sync"
)

// Cached is version 2: before a step runs, it looks for an old result with the
// same key. When there is one, the step does not run, and the steps that need it
// get the old result.
//
// The scheduler is the one of v1. Only the function that runs a step is new.
type Cached struct {
	*Parallel
	exec  Exec
	mu    sync.Mutex
	store map[string]string // key → what the command printed
}

func NewCached(exec Exec, workers int) *Cached {
	v := &Cached{exec: exec, store: map[string]string{}}
	v.Parallel = NewParallel(v.lookFirst, workers)
	return v
}

func (v *Cached) lookFirst(ctx context.Context, step Step, needs map[string]string) Result {
	key := Key(step, needs)
	if old, ok := v.load(key); ok {
		return fromCache(step, old)
	}
	result := v.exec(ctx, step, needs)
	if result.Status == Passed {
		v.save(key, result.Output)
	}
	return result
}

func fromCache(step Step, output string) Result {
	return Result{Step: step.Name, Status: Passed, Cached: true, Output: output}
}

// Key is the fingerprint of everything that the command can see. What is not
// in it can change without anybody noticing: the old result comes back, and
// the test does not run.
//
// Not in it are the programs of this machine. After an update of the compiler,
// empty the cache.
func Key(step Step, needs map[string]string) string {
	h := sha256.New()
	add := func(parts ...string) {
		for _, part := range parts {
			fmt.Fprintf(h, "%d:%s", len(part), part)
		}
	}
	addAll := func(kind string, m map[string]string) {
		for _, name := range sorted(m) {
			add(kind, name, m[name])
		}
	}
	add("command", step.Command)
	addAll("env", step.Env)
	addAll("file", step.Files)
	addAll("result", needs)
	return hex.EncodeToString(h.Sum(nil))
}

// sorted: a map of Go has no order, and the key needs one.
func sorted(m map[string]string) []string {
	return slices.Sorted(maps.Keys(m))
}

func (v *Cached) load(key string) (string, bool) {
	v.mu.Lock()
	defer v.mu.Unlock()
	output, ok := v.store[key]
	return output, ok
}

func (v *Cached) save(key, output string) {
	v.mu.Lock()
	defer v.mu.Unlock()
	v.store[key] = output
}
