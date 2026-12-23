package orchestrator

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"
)

// Resources is what a node has, or what a pod asks for.
// CPU is in millicores (1000 is one core), memory in megabytes.
type Resources struct {
	CPU      int
	MemoryMB int
}

func (r Resources) Fits(free Resources) bool {
	return r.CPU <= free.CPU && r.MemoryMB <= free.MemoryMB
}

type Node struct {
	Name     string
	Capacity Resources
	Down     bool
}

// Deployment is what somebody wants: so many pods with this image.
type Deployment struct {
	Name           string
	Image          string
	Replicas       int
	MaxSurge       int // how many pods more than Replicas an update may have
	MaxUnavailable int // how many of Replicas may be missing during an update
	Request        Resources
}

type Status string

const (
	Pending  Status = "Pending"  // no node has room for it yet
	Starting Status = "Starting" // on a node, but it does not answer yet
	Ready    Status = "Ready"    // answers requests
	Failed   Status = "Failed"   // dead, and waits to be cleared away
	Gone     Status = "Gone"     // only in a Change: the pod does not exist any more
)

// Pod is one copy that really runs.
type Pod struct {
	Name       string
	Deployment string
	Image      string
	Request    Resources
	Node       string
	Status     Status
	Age        int // ticks since it got its place on a node
	misses     int // health checks without an answer, in a row
}

// Change says what is different now. Pod is empty when somebody changed the
// deployment itself.
type Change struct {
	Deployment string
	Pod        string
	Status     Status
}

// watchBuffer is how many changes wait for a slow reader.
const watchBuffer = 100

var ErrLineDown = errors.New("the line is down")

// Cluster is the world of this lab. In Kubernetes the first half, what is
// wanted, is the API server with its database. The second half is the nodes.
// A robot reads both, and it can do two things: Start a pod and Stop a pod.
type Cluster struct {
	// Answers is the health check of a pod, asked once in every tick.
	Answers func(Pod) bool

	mu      sync.Mutex
	nodes   []*Node
	wanted  map[string]Deployment
	pods    []*Pod // oldest first
	number  int    // of the last pod: a name is never used twice
	watches map[chan Change]bool
	cut     bool
	looks   int
}

func NewCluster(nodes ...Node) *Cluster {
	c := &Cluster{
		Answers: answers,
		wanted:  make(map[string]Deployment),
		watches: make(map[chan Change]bool),
	}
	for _, n := range nodes {
		c.nodes = append(c.nodes, &n)
	}
	return c
}

// answers: a pod needs two ticks to start. An image that ends in "broken"
// starts too, but never answers.
func answers(pod Pod) bool {
	return pod.Age >= 2 && !strings.HasSuffix(pod.Image, "broken")
}

// ── What people do ───────────────────────────────────────────────────────────

// Apply says what is wanted from now on. It only writes that down.
func (c *Cluster) Apply(d Deployment) error {
	if d.Name == "" || d.Image == "" || d.Replicas < 0 || d.MaxSurge < 0 || d.MaxUnavailable < 0 {
		return errors.New("a deployment needs a name and an image, and no number below 0")
	}
	if d.MaxSurge == 0 && d.MaxUnavailable == 0 {
		return errors.New("MaxSurge and MaxUnavailable are both 0: an update could never take a step")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.wanted[d.Name] = d
	c.tell(Change{Deployment: d.Name})
	return nil
}

// Delete says that a deployment is not wanted any more.
func (c *Cluster) Delete(name string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.wanted, name)
	c.tell(Change{Deployment: name})
}

// ── What a robot can see and do ──────────────────────────────────────────────

// Wanted returns what somebody wants. For a name that nobody wants (any more)
// that is a deployment with 0 replicas.
func (c *Cluster) Wanted(name string) Deployment {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.looks++
	if d, ok := c.wanted[name]; ok {
		return d
	}
	return Deployment{Name: name}
}

// Pods returns the pods of a deployment, the oldest first.
func (c *Cluster) Pods(deployment string) []Pod {
	c.mu.Lock()
	defer c.mu.Unlock()
	var list []Pod
	for _, pod := range c.pods {
		if pod.Deployment == deployment {
			list = append(list, *pod)
		}
	}
	return list
}

// Names lists every deployment that is wanted, and also those that are not
// wanted any more but still have pods.
func (c *Cluster) Names() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	var names []string
	for name := range c.wanted {
		names = append(names, name)
	}
	for _, pod := range c.pods {
		names = append(names, pod.Deployment)
	}
	slices.Sort(names)
	return slices.Compact(names)
}

// Start creates a pod. A node takes it in the next tick, if one has room.
func (c *Cluster) Start(d Deployment) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.number++
	pod := &Pod{
		Name:       fmt.Sprintf("%s-%d", d.Name, c.number),
		Deployment: d.Name,
		Image:      d.Image,
		Request:    d.Request,
	}
	c.pods = append(c.pods, pod)
	c.set(pod, Pending)
	return pod.Name
}

// Stop removes a pod, dead or alive. It returns false when there is no such pod.
func (c *Cluster) Stop(name string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	i := slices.IndexFunc(c.pods, func(p *Pod) bool { return p.Name == name })
	if i < 0 {
		return false
	}
	pod := c.pods[i]
	c.pods = slices.Delete(c.pods, i, i+1)
	c.set(pod, Gone)
	return true
}

// Watch gives every change from now on. The channel is closed when the line
// breaks, and also when the reader is so slow that the buffer is full. Then a
// change would get lost, and the reader has to know that.
func (c *Cluster) Watch(ctx context.Context) (<-chan Change, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cut {
		return nil, ErrLineDown
	}
	w := make(chan Change, watchBuffer)
	c.watches[w] = true
	context.AfterFunc(ctx, func() {
		c.mu.Lock()
		defer c.mu.Unlock()
		c.hangUp(w)
	})
	return w, nil
}

// ── What happens on the nodes ────────────────────────────────────────────────

// Run lets the time pass, one tick every second, until ctx ends.
func (c *Cluster) Run(ctx context.Context) {
	for ctx.Err() == nil {
		time.Sleep(time.Second)
		c.Tick()
	}
}

// Tick is one second on the nodes: a pod finds a place, starts, answers or not.
func (c *Cluster) Tick() {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, pod := range c.pods {
		switch pod.Status {
		case Pending:
			c.place(pod)
		case Starting, Ready:
			pod.Age++
			c.check(pod)
		}
	}
}

// place puts a pod on the first node that has room. When none has, the pod
// stays Pending and gets another chance in the next tick.
func (c *Cluster) place(pod *Pod) {
	for _, node := range c.nodes {
		if !node.Down && pod.Request.Fits(c.free(node)) {
			pod.Node = node.Name
			c.set(pod, Starting)
			return
		}
	}
}

// free is what is left on a node. It is worked out from the pods every time, so
// nobody can forget to give a place back.
func (c *Cluster) free(node *Node) Resources {
	left := node.Capacity
	for _, pod := range c.pods {
		if pod.Node == node.Name {
			left.CPU -= pod.Request.CPU
			left.MemoryMB -= pod.Request.MemoryMB
		}
	}
	return left
}

// check asks a pod if it answers. The first answer makes it Ready. Three misses
// in a row make it Failed: one slow answer is no reason to throw a pod away.
func (c *Cluster) check(pod *Pod) {
	if c.Answers(*pod) {
		pod.misses = 0
		c.set(pod, Ready)
		return
	}
	pod.misses++
	if pod.Status == Ready && pod.misses >= 3 {
		c.set(pod, Failed)
	}
}

// set changes the status of a pod and tells everybody who watches.
func (c *Cluster) set(pod *Pod, status Status) {
	if pod.Status != status {
		pod.Status = status
		c.tell(Change{Deployment: pod.Deployment, Pod: pod.Name, Status: status})
	}
}

func (c *Cluster) tell(change Change) {
	for w := range c.watches {
		select {
		case w <- change:
		default:
			c.hangUp(w)
		}
	}
}

func (c *Cluster) hangUp(w chan Change) {
	if c.watches[w] {
		delete(c.watches, w)
		close(w)
	}
}

// ── What can go wrong ────────────────────────────────────────────────────────

// Crash kills one pod. It returns false when there is no such pod.
func (c *Cluster) Crash(name string) bool {
	return c.crash(func(p *Pod) bool { return p.Name == name })
}

// CrashNode takes a node away, and every pod on it.
func (c *Cluster) CrashNode(name string) {
	c.mu.Lock()
	for _, node := range c.nodes {
		if node.Name == name {
			node.Down = true
		}
	}
	c.mu.Unlock()
	c.crash(func(p *Pod) bool { return p.Node == name })
}

func (c *Cluster) crash(hit func(*Pod) bool) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	found := false
	for _, pod := range c.pods {
		if hit(pod) {
			c.set(pod, Failed)
			found = true
		}
	}
	return found
}

// CutLine breaks the line: every watch ends, and nobody can start a new one.
func (c *Cluster) CutLine() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cut = true
	for w := range c.watches {
		c.hangUp(w)
	}
}

// MendLine lets people watch again.
func (c *Cluster) MendLine() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cut = false
}

// Looks counts how often a robot has asked what is wanted: once for every
// message (v0) or comparison (v1, v2, v3).
func (c *Cluster) Looks() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.looks
}

// Nodes returns the nodes and what is still free on each of them.
func (c *Cluster) Nodes() (nodes []Node, free []Resources) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, node := range c.nodes {
		nodes = append(nodes, *node)
		free = append(free, c.free(node))
	}
	return nodes, free
}
