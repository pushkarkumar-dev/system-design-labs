package orchestrator

import (
	"context"
	"fmt"
	"testing"
	"testing/synctest"
	"time"
)

// The robots run for real here, with their own goroutines. Only the clock is
// not real: inside synctest.Test the time jumps forward as soon as everybody
// sleeps or waits. A minute of the cluster takes less than a millisecond.

type run struct {
	*testing.T
	*Cluster
	d            Deployment
	fewest, most int // Ready pods, and all pods, since begin()
}

// start runs one version for a deployment until all of its pods answer.
func start(t *testing.T, version int, d Deployment, nodes ...Node) *run {
	if len(nodes) == 0 {
		nodes = []Node{node("n1", 8), node("n2", 8)}
	}
	r := &run{T: t, Cluster: NewCluster(nodes...), d: d}
	robot, err := NewRobot(version, r.Cluster, 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	go robot.Run(t.Context())
	go r.Cluster.Run(t.Context())
	synctest.Wait()
	r.apply(d)
	r.pass(20)
	r.wantReady(d.Replicas, d.Image)
	r.begin()
	return r
}

func (r *run) apply(d Deployment) {
	r.Helper()
	if err := r.Apply(d); err != nil {
		r.Fatal(err)
	}
}

func (r *run) begin() { r.fewest, r.most = 1000, 0 }

// pass lets some seconds go by, and counts the pods in every one of them.
func (r *run) pass(seconds int) {
	for range seconds {
		time.Sleep(time.Second)
		synctest.Wait()
		pods := r.Pods(r.d.Name)
		r.fewest = min(r.fewest, count(pods, Ready))
		r.most = max(r.most, len(pods))
	}
}

func (r *run) wantReady(n int, image string) {
	r.Helper()
	pods := r.Pods(r.d.Name)
	good := 0
	for _, pod := range pods {
		if pod.Status == Ready && pod.Image == image {
			good++
		}
	}
	if good != n || len(pods) != n {
		r.Errorf("%d pods, %d of them ready with %s, want %d: %+v", len(pods), good, image, n, pods)
	}
}

func each(t *testing.T, versions []int, f func(t *testing.T, version int)) {
	for _, v := range versions {
		t.Run(fmt.Sprint("v", v), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				// The clock stops when the test ends. Give everybody time to go home.
				t.Cleanup(func() { time.Sleep(time.Minute) })
				f(t, v)
			})
		})
	}
}

var all = []int{0, 1, 2, 3}

func TestADeadPodIsReplaced(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		r.Crash(r.Pods("shop")[0].Name)
		r.pass(20)
		r.wantReady(3, "shop:1")
	})
}

func TestADeadNodeIsReplaced(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		r.CrashNode("n1")
		r.pass(20)
		r.wantReady(3, "shop:1")
	})
}

// The difference between v0 and all others: nobody told us that pods died.
func TestPodsThatDieWhileTheLineIsCut(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		r.CutLine()
		r.pass(1)
		r.Crash(r.Pods("shop")[0].Name)
		r.Crash(r.Pods("shop")[1].Name)
		r.pass(3)
		r.MendLine()
		r.pass(600)
		if version == 0 {
			if got := count(r.Pods("shop"), Ready); got != 1 {
				t.Errorf("v0 has %d ready pods; it cannot know about the two dead ones", got)
			}
			return
		}
		r.wantReady(3, "shop:1")
	})
}

// The difference between v1 and v2: does anybody answer during the update?
func TestAnUpdate(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		r.apply(shop("shop:2"))
		r.pass(60)
		r.wantReady(3, "shop:2")
		if version < 2 {
			if r.fewest != 0 {
				t.Errorf("fewest ready pods %d: this version stops all old pods at once", r.fewest)
			}
			return
		}
		if r.fewest < 2 || r.most > 4 {
			t.Errorf("between %d ready and %d pods, allowed are 2 and 4", r.fewest, r.most)
		}
	})
}

func TestABrokenUpdate(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		r.apply(shop("shop:broken"))
		r.pass(300)
		if version < 2 {
			if r.fewest != 0 {
				t.Errorf("fewest ready pods %d: this version stops all old pods at once", r.fewest)
			}
			return
		}
		if r.fewest < 2 || r.most > 4 {
			t.Errorf("between %d ready and %d pods, allowed are 2 and 4", r.fewest, r.most)
		}
		// Going back is only another update.
		r.apply(shop("shop:1"))
		r.pass(60)
		r.wantReady(3, "shop:1")
		if r.fewest < 2 {
			t.Errorf("on the way back only %d were ready", r.fewest)
		}
	})
}

// Both limits, in every second of an update. The old code broke them with
// 10 replicas, surge 3 and unavailable 2: it had 15 pods where 13 are allowed.
func TestBothLimitsHoldAllTheTime(t *testing.T) {
	each(t, []int{2, 3}, func(t *testing.T, version int) {
		for _, c := range []struct{ replicas, surge, unavailable int }{
			{10, 3, 2}, {10, 1, 3}, {10, 0, 1}, {10, 1, 0}, {3, 1, 1}, {1, 1, 0}, {4, 9, 9},
		} {
			d := Deployment{Name: "shop", Image: "shop:1", Replicas: c.replicas, MaxSurge: c.surge, MaxUnavailable: c.unavailable}
			r := start(t, version, d)
			d.Image = "shop:2"
			r.apply(d)
			r.pass(200)
			r.wantReady(c.replicas, "shop:2")
			if r.most > c.replicas+c.surge || r.fewest < c.replicas-c.unavailable {
				t.Errorf("%+v: between %d ready and %d pods", c, r.fewest, r.most)
			}
		}
	})
}

// On a full node there is no room for one pod more. MaxUnavailable 1 lets the
// robot stop an old one first. The old code waited for ever.
func TestAnUpdateOnAFullNode(t *testing.T) {
	each(t, []int{1, 2, 3}, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"), node("n1", 3))
		r.apply(shop("shop:2"))
		r.pass(200)
		r.wantReady(3, "shop:2")
		if version >= 2 && r.fewest < 2 {
			t.Errorf("only %d ready", r.fewest)
		}
	})
}

// Here nothing can move: the new pod finds no place, and no old one may go before
// the new one answers. Nothing breaks, but the update never ends.
func TestAFullNodeWithoutAPodToSpare(t *testing.T) {
	each(t, []int{2, 3}, func(t *testing.T, version int) {
		d := shop("shop:1")
		d.MaxUnavailable = 0
		r := start(t, version, d, node("n1", 3))
		d.Image = "shop:2"
		r.apply(d)
		r.pass(3600)
		pods := r.Pods("shop")
		if r.fewest != 3 || len(pods) != 4 || pods[3].Status != Pending || pods[3].Image != "shop:2" {
			t.Errorf("fewest ready %d, and now: %+v", r.fewest, pods)
		}
	})
}

// Update after update. The old code took places and never gave them back: with
// room for four pods, the third update of two pods failed.
func TestTenUpdatesOneAfterTheOther(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"), node("n1", 4))
		for i := 2; i <= 10; i++ {
			image := fmt.Sprint("shop:", i)
			r.apply(shop(image))
			r.pass(60)
			r.wantReady(3, image)
		}
		r.Crash(r.Pods("shop")[0].Name) // and it still heals
		r.pass(20)
		r.wantReady(3, "shop:10")
	})
}

func TestMoreFewerAndNone(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		d := shop("shop:1")
		for _, n := range []int{5, 2, 0, 4} {
			d.Replicas = n
			r.apply(d)
			r.pass(60)
			r.wantReady(n, "shop:1")
		}
		r.Delete("shop")
		r.pass(60)
		if pods := r.Pods("shop"); len(pods) != 0 {
			t.Errorf("deleted, but still there: %+v", pods)
		}
	})
}

// When nothing is different, nothing may happen.
func TestAQuietHour(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		r := start(t, version, shop("shop:1"))
		before, looks := r.Pods("shop"), r.Looks()
		r.pass(3600)
		after := r.Pods("shop")
		for i := range before {
			if before[i].Name != after[i].Name {
				t.Errorf("%s was replaced by %s, for no reason", before[i].Name, after[i].Name)
			}
		}
		looks = r.Looks() - looks
		if version == 1 || version == 2 {
			if looks != 720 {
				t.Errorf("%d looks in an hour, want one in 5 seconds", looks)
			}
		} else if looks != 0 {
			t.Errorf("%d looks, but nothing has changed", looks)
		}
	})
}

// What existed before the robot started has to be found too. The old informer
// missed it, and its own test waited for ever.
func TestARobotThatStartsLate(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		c := NewCluster(node("n1", 8))
		if err := c.Apply(shop("shop:1")); err != nil {
			t.Fatal(err)
		}
		robot, _ := NewRobot(version, c, 5*time.Second)
		go robot.Run(t.Context())
		go c.Run(t.Context())
		r := &run{T: t, Cluster: c, d: shop("shop:1")}
		r.pass(20)
		if version == 0 {
			if n := len(r.Pods("shop")); n != 0 {
				t.Errorf("v0 has %d pods, but nobody sent it a message", n)
			}
			return
		}
		r.wantReady(3, "shop:1")
	})
}

func TestARobotStopsWhenItIsTold(t *testing.T) {
	each(t, all, func(t *testing.T, version int) {
		c := NewCluster(node("n1", 8))
		robot, _ := NewRobot(version, c, 5*time.Second)
		ctx, cancel := context.WithCancel(t.Context())
		stopped := make(chan struct{})
		go func() { robot.Run(ctx); close(stopped) }()
		time.Sleep(time.Minute)
		cancel()
		time.Sleep(time.Minute)
		select {
		case <-stopped:
		default:
			t.Error("still running") // synctest also fails when a goroutine is left over
		}
	})
}

func TestThereIsNoVersion4(t *testing.T) {
	if _, err := NewRobot(4, NewCluster(), time.Second); err == nil {
		t.Error("NewRobot(4) says nothing")
	}
}
