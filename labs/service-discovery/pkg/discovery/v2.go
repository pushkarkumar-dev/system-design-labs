// v2: a list of one's own.
//
// The caller keeps the list, and fetches a new one every 30 seconds. Most
// requests need no question to the registry any more. And when the registry is
// down, the caller goes on with the list that it has.
//
// It does the same when the registry sends an empty list. Most likely the
// registry has just restarted and does not know anybody yet. With no address at
// all, every request fails for sure.
//
// One problem is left. The list can be 30 seconds old. Requests go to a server
// that has left properly, and a new server waits for its first request.
package discovery

import "time"

// PollingCaller fetches the list from time to time.
type PollingCaller struct {
	service string
	ask     Ask
	clock   func() time.Time

	list    []Instance
	fetched time.Time
	turn    turn
}

// NewPollingCaller makes a v2 caller.
func NewPollingCaller(service string, ask Ask, clock func() time.Time) *PollingCaller {
	return &PollingCaller{service: service, ask: ask, clock: clock}
}

// Next returns the server for the next request.
func (c *PollingCaller) Next() (Instance, error) {
	age := c.clock().Sub(c.fetched)
	if age >= Refresh || len(c.list) == 0 {
		c.fetch()
	}
	return c.turn.pick(c.list)
}

func (c *PollingCaller) fetch() {
	c.fetched = c.clock()
	list, err := c.ask(c.service)
	if err != nil || len(list) == 0 {
		return // an old list is better than none
	}
	c.list = list
}
