package obs

import "sync"

// Average is v0: two numbers for each service, how many requests there were
// and how long they took together.
//
// That is small, and it never grows. But 99 requests of 10 ms and one of 2 s
// have an average of 29.9 ms, and that looks fine.
type Average struct {
	mu    sync.Mutex
	count map[string]int
	total map[string]float64
}

func NewAverage() *Average {
	return &Average{count: map[string]int{}, total: map[string]float64{}}
}

func (a *Average) Done(r Request) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.count[r.Service]++
	a.total[r.Service] += r.Ms
}

// Mean is the average time of a service in ms.
func (a *Average) Mean(service string) float64 {
	a.mu.Lock()
	defer a.mu.Unlock()
	count := float64(a.count[service])
	if count == 0 {
		return 0
	}
	return a.total[service] / count
}
