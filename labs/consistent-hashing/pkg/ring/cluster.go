// cluster.go: the servers with their data.
//
// A ring only says where a key should be. A Cluster remembers where it is, so
// you can see the difference after a server joins or dies.
package ring

import (
	"maps"
	"math"
	"slices"
)

// Cluster is a cache on several servers. Every server is a set of keys here.
type Cluster struct {
	ring Router
	data map[string]map[string]bool // server → the keys it has
}

// NewCluster starts the servers without any data.
func NewCluster(ring Router, nodes ...Node) *Cluster {
	c := &Cluster{ring: ring, data: map[string]map[string]bool{}}
	for _, n := range nodes {
		c.Join(n)
	}
	return c
}

// Join starts an empty server and tells the ring about it.
func (c *Cluster) Join(n Node) {
	c.ring.Add(n)
	if c.data[n.Name] == nil {
		c.data[n.Name] = map[string]bool{}
	}
}

// Crash takes a server away, with everything it had.
func (c *Cluster) Crash(name string) {
	c.ring.Remove(name)
	delete(c.data, name)
}

// Put stores a key on every server that the ring names.
func (c *Cluster) Put(key string) {
	for _, node := range owners(c.ring, key) {
		c.data[node][key] = true
	}
}

// Has asks the servers that the ring names, one after the other.
func (c *Cluster) Has(key string) bool {
	for _, node := range owners(c.ring, key) {
		if c.data[node][key] {
			return true
		}
	}
	return false
}

// Missing counts the keys that nobody finds. A cache has to get each of them
// from the database again.
func (c *Cluster) Missing(keys []string) int {
	missing := 0
	for _, key := range keys {
		if !c.Has(key) {
			missing++
		}
	}
	return missing
}

// Load counts how many of the keys every server has to answer for.
func (c *Cluster) Load(keys []string) map[string]int {
	return Load(c.ring, slices.Collect(maps.Keys(c.data)), keys)
}

// Load counts how many of the keys belong to every server. A server without any
// key is in there too, with 0.
func Load(r Router, nodes, keys []string) map[string]int {
	load := map[string]int{}
	for _, node := range nodes {
		load[node] = 0
	}
	for _, key := range keys {
		if node := r.Owner(key); node != "" {
			load[node]++
		}
	}
	return load
}

// Spread says how unequal a load is: the standard deviation as a part of the
// average. 0 is perfectly fair. With s servers and m marks for each of them, it
// is around sqrt((s-1) / (s*m+1)) for a ring.
func Spread(load map[string]int) float64 {
	total := 0
	for _, n := range load {
		total += n
	}
	if total == 0 {
		return 0
	}
	average := float64(total) / float64(len(load))
	sum := 0.0
	for _, n := range load {
		diff := float64(n) - average
		sum += diff * diff
	}
	return math.Sqrt(sum/float64(len(load))) / average
}

func owners(r Router, key string) []string {
	if c, ok := r.(*CopyRing); ok {
		return c.Owners(key)
	}
	if owner := r.Owner(key); owner != "" {
		return []string{owner}
	}
	return nil
}
