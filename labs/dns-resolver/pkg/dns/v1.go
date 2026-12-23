package dns

// walkOnce is v1. It writes every answer down, for as long as the owner of the
// name allows it.
//
// Problem: it only knows whole answers. For mail.example.com it starts at the
// root again, although it was at the servers of example.com a second ago. And a
// name with a typing mistake costs the whole way every time.
func (r *Resolver) walkOnce(q Question, t *trip) (finding, error) {
	if known, ok := r.look(q); ok {
		return known, nil
	}
	found, err := r.walk(q, t)
	if err == nil && len(found.records) > 0 {
		r.write(q, found)
	}
	return found, err
}

// look finds a note that is still good.
func (r *Resolver) look(q Question) (finding, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, kind := range []uint16{q.Type, CNAME, allTypes} {
		note, ok := r.notes[Question{q.Name, kind}]
		if ok && ahead(note.until) {
			return note, true
		}
	}
	return finding{}, false
}

// write makes a note. An alias is an answer to questions of all types, and so is
// "this name does not exist".
func (r *Resolver) write(q Question, found finding) {
	if _, ok := found.alias(q); ok {
		q.Type = CNAME
	}
	if found.code == NXDomain {
		q.Type = allTypes
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	makeRoom(r.notes)
	r.notes[q] = found
}

const (
	allTypes = 0 // no record has this type
	maxNotes = 100_000
)

// makeRoom throws a note away when there are too many. Otherwise somebody who
// asks for a million invented names fills our memory. Which one goes is chance:
// Go starts anywhere in a map.
func makeRoom[K comparable, V any](notes map[K]V) {
	for some := range notes {
		if len(notes) < maxNotes {
			return
		}
		delete(notes, some)
	}
}

// Forget empties the notebook.
func (r *Resolver) Forget() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.notes = map[Question]finding{}
	r.zones = map[string]*zone{}
}
