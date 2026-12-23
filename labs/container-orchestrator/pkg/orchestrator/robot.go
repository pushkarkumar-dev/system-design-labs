package orchestrator

import (
	"context"
	"fmt"
	"time"
)

// Robot keeps a cluster in order until ctx ends.
type Robot interface {
	Run(ctx context.Context)
}

// NewRobot returns the robot of a version, 0 to 3. V1 and V2 look at everything
// once in every `every`. V0 and V3 wait for messages and don't use it.
func NewRobot(version int, c *Cluster, every time.Duration) (Robot, error) {
	switch version {
	case 0:
		return &V0{cluster: c}, nil
	case 1:
		return &V1{cluster: c, every: every}, nil
	case 2:
		return &V2{cluster: c, every: every}, nil
	case 3:
		return &V3{V2: V2{cluster: c}, queue: NewQueue(), workers: 2}, nil
	}
	return nil, fmt.Errorf("there is no version %d", version)
}
