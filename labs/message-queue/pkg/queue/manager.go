package queue

import (
	"errors"
	"fmt"
	"sync"
	"time"
)

// Manager knows the queues by their names.
type Manager struct {
	mu      sync.Mutex
	clock   Clock
	queues  map[string]*GroupQueue
	configs map[string]Config
}

// Config is how a queue behaves.
type Config struct {
	Hide        time.Duration // how long a worker has a message for itself
	MaxReceives int
	DeadLetters string // name of another queue, or "": no end of tries
}

func NewManager(clock Clock) *Manager {
	return &Manager{
		clock:   clock,
		queues:  map[string]*GroupQueue{},
		configs: map[string]Config{},
	}
}

// Create makes a queue. If it is there already with the same settings, you get
// that one. The queue for the dead letters has to exist first, and may have no
// dead letters of its own: nobody would look into a third queue.
func (m *Manager) Create(name string, cfg Config) (*GroupQueue, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	if name == "" {
		return nil, errors.New("a queue needs a name")
	}
	if old, exists := m.configs[name]; exists {
		if old == cfg {
			return m.queues[name], nil
		}
		return nil, fmt.Errorf("queue %q exists already, with other settings", name)
	}
	if cfg.Hide <= 0 {
		return nil, errors.New("the visibility timeout must be longer than 0")
	}
	var dead *GroupQueue
	if cfg.DeadLetters != "" {
		dead = m.queues[cfg.DeadLetters]
		if dead == nil {
			return nil, fmt.Errorf("make the queue %q for the dead letters first", cfg.DeadLetters)
		}
		if dead.dead != nil {
			return nil, fmt.Errorf("queue %q has dead letters of its own", cfg.DeadLetters)
		}
		if cfg.MaxReceives < 1 {
			return nil, errors.New("the number of tries must be 1 or more")
		}
	}
	q := NewGroupQueue(cfg.Hide, cfg.MaxReceives, dead, m.clock)
	m.queues[name] = q
	m.configs[name] = cfg
	return q, nil
}

// Queue finds a queue, or returns nil.
func (m *Manager) Queue(name string) *GroupQueue {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.queues[name]
}
