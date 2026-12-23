package dns

import "strings"

// walkTheRest is v2. It also writes down who is responsible for which part of
// the tree, and starts there. And it writes down every "no".
//
// What it costs: when the owner of a name changes something, we believe our
// notes until their time is over. That was so in v1 already.
func (r *Resolver) walkTheRest(q Question, t *trip) (finding, error) {
	if known, ok := r.look(q); ok {
		return known, nil
	}
	zone := r.nearest(q.Name)
	for {
		found, next, err := r.askZone(zone, q, t)
		if err == errNoReply && zone.noted {
			zone = r.crossOut(zone, q.Name)
			continue
		}
		if err != nil {
			return found, err
		}
		if next == nil {
			r.write(q, found)
			return found, nil
		}
		r.remember(next)
		zone = next
	}
}

// nearest is the part of the tree closest to a name that we know already. For
// "mail.example.com." it tries "example.com." and then "com.".
func (r *Resolver) nearest(name string) *zone {
	r.mu.Lock()
	defer r.mu.Unlock()
	for name != "" {
		zone, ok := r.zones[name]
		if ok && ahead(zone.until) {
			return zone
		}
		_, name, _ = strings.Cut(name, ".")
	}
	return r.root
}

func (r *Resolver) remember(z *zone) {
	note := *z
	note.noted = true
	r.mu.Lock()
	defer r.mu.Unlock()
	makeRoom(r.zones)
	r.zones[z.name] = &note
}

// crossOut removes a note when nobody answers there. Perhaps the zone has new
// name servers, and the zone above knows them.
func (r *Resolver) crossOut(z *zone, name string) *zone {
	r.mu.Lock()
	delete(r.zones, z.name)
	r.mu.Unlock()
	return r.nearest(name)
}
