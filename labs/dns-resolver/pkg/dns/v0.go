package dns

// walk is v0. It starts at the root and lets itself be sent on, until a name
// server has the answer.
//
// Problem: it forgets everything at once. The same question a second later costs
// the whole way again, and every question of the world ends up at the root.
func (r *Resolver) walk(q Question, t *trip) (finding, error) {
	zone := r.root
	for {
		found, next, err := r.askZone(zone, q, t)
		if next == nil || err != nil {
			return found, err
		}
		zone = next // they know more
	}
}
