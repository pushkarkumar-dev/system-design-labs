package cdn

import "net/http"

// NewTiered is v2: the machines of all cities ask one shared cache, the region,
// and only the region asks the origin. Both are v1, one behind the other.
//
// It has much more room than a city. So a page that is rare in one city still
// finds a copy there.
//
// What it costs: a page that nobody has takes one more step.
func NewTiered(origin http.RoundTripper, cities, room int) *Network {
	n := &Network{Region: NewCoalescing(origin, 100*room)}
	for range cities {
		city := NewCoalescing(n.Region, room)
		n.Cities = append(n.Cities, city)
	}
	return n
}
