package cicd

import "fmt"

// ValidateDAG finds names that are used twice, needs that do not exist, and
// steps that wait for each other in a circle.
func ValidateDAG(steps []Step) error {
	byName := make(map[string]Step, len(steps))
	for _, step := range steps {
		if step.Name == "" {
			return fmt.Errorf("a step has no name")
		}
		if _, twice := byName[step.Name]; twice {
			return fmt.Errorf("two steps have the name %q", step.Name)
		}
		byName[step.Name] = step
	}

	// A step is unseen, open (we are looking at what it needs) or done. Whoever
	// meets an open step again has walked in a circle.
	const unseen, open, done = 0, 1, 2
	state := make(map[string]int, len(steps))
	var visit func(name string) error
	visit = func(name string) error {
		switch state[name] {
		case done:
			return nil
		case open:
			return fmt.Errorf("cycle: step %q waits for itself", name)
		}
		state[name] = open
		for _, need := range byName[name].Needs {
			if _, exists := byName[need]; !exists {
				return fmt.Errorf("step %q needs %q, which does not exist", name, need)
			}
			if err := visit(need); err != nil {
				return err
			}
		}
		state[name] = done
		return nil
	}
	for _, step := range steps {
		if err := visit(step.Name); err != nil {
			return err
		}
	}
	return nil
}

// TopoSort puts the steps in an order in which every step comes after the
// steps that it needs. It is Kahn's algorithm: again and again, take a step
// that waits for nothing any more.
func TopoSort(steps []Step) ([]Step, error) {
	if err := ValidateDAG(steps); err != nil {
		return nil, err
	}
	waitsFor := make(map[string]int, len(steps)) // how many needs are not done
	neededBy := make(map[string][]Step, len(steps))
	var free []Step
	for _, step := range steps {
		waitsFor[step.Name] = len(step.Needs)
		for _, need := range step.Needs {
			neededBy[need] = append(neededBy[need], step)
		}
		if len(step.Needs) == 0 {
			free = append(free, step)
		}
	}

	order := make([]Step, 0, len(steps))
	for len(free) > 0 {
		step := free[0]
		free = free[1:]
		order = append(order, step)
		for _, next := range neededBy[step.Name] {
			waitsFor[next.Name]--
			if waitsFor[next.Name] == 0 {
				free = append(free, next)
			}
		}
	}
	if len(order) != len(steps) {
		return nil, fmt.Errorf("a cycle: only %d of %d steps can start", len(order), len(steps))
	}
	return order, nil
}
