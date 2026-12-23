package orchestrator

import (
	"context"
	"errors"
	"fmt"
	"testing"
)

// shop is the deployment of most tests: three pods, one core each.
func shop(image string) Deployment {
	return Deployment{
		Name: "shop", Image: image, Replicas: 3,
		MaxSurge: 1, MaxUnavailable: 1,
		Request: Resources{CPU: 1000, MemoryMB: 256},
	}
}

func node(name string, cores int) Node {
	return Node{Name: name, Capacity: Resources{CPU: cores * 1000, MemoryMB: cores * 1024}}
}

func ticks(c *Cluster, n int) {
	for range n {
		c.Tick()
	}
}

func count(pods []Pod, status Status) int {
	n := 0
	for _, pod := range pods {
		if pod.Status == status {
			n++
		}
	}
	return n
}

func TestAPodGoesToTheFirstNodeWithRoom(t *testing.T) {
	c := NewCluster(node("small", 1), node("big", 4))
	d := shop("shop:1")
	d.Request.CPU = 2000
	c.Start(d)
	c.Tick()
	if pod := c.Pods("shop")[0]; pod.Node != "big" || pod.Status != Starting {
		t.Errorf("got %+v, want it to start on the big node", pod)
	}
	if _, free := c.Nodes(); free[1] != (Resources{CPU: 2000, MemoryMB: 3840}) {
		t.Errorf("free on the big node: %+v", free[1])
	}
}

func TestAPodThatDoesNotFitWaits(t *testing.T) {
	c := NewCluster(node("n1", 1))
	c.Start(shop("shop:1"))
	c.Start(shop("shop:1"))
	ticks(c, 5)
	pods := c.Pods("shop")
	if pods[0].Status != Ready || pods[1].Status != Pending || pods[1].Node != "" {
		t.Fatalf("one core for two pods, and got %+v", pods)
	}
	c.Stop(pods[0].Name)
	c.Tick()
	if got := c.Pods("shop")[0]; got.Name != pods[1].Name || got.Status != Starting {
		t.Errorf("the place is free, but the waiting pod is %+v", got)
	}
}

// The old code took the place of every pod and never gave it back.
func TestStoppingAPodGivesItsPlaceBack(t *testing.T) {
	c := NewCluster(node("n1", 1))
	for i := range 20 {
		name := c.Start(shop(fmt.Sprint("shop:", i)))
		c.Tick()
		if pod := c.Pods("shop")[0]; pod.Status != Starting {
			t.Fatalf("pod %d has no place, but the node is empty: %+v", i, pod)
		}
		c.Stop(name)
	}
	if _, free := c.Nodes(); free[0].CPU != 1000 {
		t.Errorf("free after all pods are gone: %d, want 1000", free[0].CPU)
	}
}

func TestTwoPodsNeverHaveTheSameName(t *testing.T) {
	c := NewCluster(node("n1", 100))
	seen := map[string]bool{}
	for range 50 {
		name := c.Start(shop("shop:1"))
		if seen[name] {
			t.Fatalf("%s exists twice", name)
		}
		seen[name] = true
		c.Stop(name)
	}
}

func TestThreeMissesInARowMakeAPodFail(t *testing.T) {
	c := NewCluster(node("n1", 1))
	well := true
	c.Answers = func(Pod) bool { return well }
	c.Start(shop("shop:1"))
	ticks(c, 2)
	for i, step := range []struct {
		answers bool
		want    Status
	}{
		{false, Ready}, {false, Ready}, {true, Ready}, // two misses, then an answer: starts at 0 again
		{false, Ready}, {false, Ready}, {false, Failed},
	} {
		well = step.answers
		c.Tick()
		if got := c.Pods("shop")[0].Status; got != step.want {
			t.Fatalf("after check %d: %s, want %s", i+1, got, step.want)
		}
	}
}

func TestABrokenImageStartsButNeverAnswers(t *testing.T) {
	c := NewCluster(node("n1", 1))
	c.Start(shop("shop:broken"))
	ticks(c, 50)
	if got := c.Pods("shop")[0].Status; got != Starting {
		t.Errorf("status %s, want Starting", got)
	}
}

func TestADeadNodeTakesItsPodsWithIt(t *testing.T) {
	c := NewCluster(node("n1", 2), node("n2", 2))
	for range 3 {
		c.Start(shop("shop:1"))
	}
	ticks(c, 3)
	c.CrashNode("n1")
	if got := count(c.Pods("shop"), Failed); got != 2 {
		t.Fatalf("%d pods failed, want the 2 of node n1", got)
	}
	c.Start(shop("shop:1"))
	c.Tick()
	if pod := c.Pods("shop")[3]; pod.Node != "n2" {
		t.Errorf("a new pod went to %q, but n1 is dead", pod.Node)
	}
}

func TestApplyRefusesWhatCanNeverWork(t *testing.T) {
	c := NewCluster()
	d := shop("shop:1")
	d.MaxSurge, d.MaxUnavailable = 0, 0
	if c.Apply(d) == nil {
		t.Error("both limits are 0, and nobody complains")
	}
	d = shop("shop:1")
	d.Replicas = -1
	if c.Apply(d) == nil {
		t.Error("-1 replicas, and nobody complains")
	}
	if len(c.Names()) != 0 {
		t.Error("a refused deployment was written down")
	}
}

func TestAWatchTellsEveryChange(t *testing.T) {
	c := NewCluster(node("n1", 1))
	line, _ := c.Watch(context.Background())
	_ = c.Apply(shop("shop:1"))
	name := c.Start(shop("shop:1"))
	ticks(c, 2)
	c.Crash(name)
	c.Stop(name)
	c.Delete("shop")
	want := []Change{
		{"shop", "", ""},
		{"shop", name, Pending}, {"shop", name, Starting},
		{"shop", name, Failed}, {"shop", name, Gone},
		{"shop", "", ""},
	}
	for i, w := range want {
		if got := <-line; got != w {
			t.Fatalf("change %d is %+v, want %+v", i+1, got, w)
		}
	}
}

// The old store threw changes away when the buffer was full, and said nothing.
func TestASlowReaderIsToldThatItMissedSomething(t *testing.T) {
	c := NewCluster()
	slow, _ := c.Watch(context.Background())
	for range watchBuffer + 1 {
		c.Start(shop("shop:1"))
	}
	n := 0
	for range slow { // ends only because the channel is closed
		n++
	}
	if n != watchBuffer {
		t.Errorf("got %d changes, want the %d of the buffer", n, watchBuffer)
	}
}

func TestACutLineEndsEveryWatch(t *testing.T) {
	c := NewCluster()
	line, _ := c.Watch(context.Background())
	c.CutLine()
	if _, open := <-line; open {
		t.Error("the watch goes on")
	}
	if _, err := c.Watch(context.Background()); !errors.Is(err, ErrLineDown) {
		t.Errorf("a new watch says %v", err)
	}
	c.MendLine()
	if _, err := c.Watch(context.Background()); err != nil {
		t.Errorf("the line works again, but: %v", err)
	}
}
