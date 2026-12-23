package cdn

import (
	"container/list"
	"net/http"
)

// shelf holds the copies. When it is full, the copy that nobody asked for the
// longest time has to go (LRU, least recently used). It has no lock of its own:
// a version locks it together with everything that has to match.
type shelf struct {
	room   int // in bytes
	used   int
	order  *list.List // the copy that was used last stands in front
	places map[string]*list.Element
}

type place struct {
	name, url string
	page      *Copy
}

// headerRoom is about what the headers and our own notes for a copy take.
// Without it, a million empty pages would need no room at all.
const headerRoom = 1000

func (p place) size() int { return len(p.page.Body) + headerRoom }

func newShelf(room int) *shelf {
	return &shelf{room: room, order: list.New(), places: map[string]*list.Element{}}
}

// name is the name of the copy that fits this question: the URL, and the
// headers that matter for it. The last answer for this URL has told us which.
func (s *shelf) name(r *http.Request) string {
	url := r.URL.RequestURI()
	return url + variant(s.find(url).Header, r)
}

// find returns an empty copy when there is none. That one is never fresh.
func (s *shelf) find(name string) *Copy {
	e, ok := s.places[name]
	if !ok {
		return &Copy{}
	}
	s.order.MoveToFront(e)
	return e.Value.(place).page
}

// put stores the answer to a question, and returns the name it stands under.
func (s *shelf) put(r *http.Request, page *Copy) (name string) {
	url := r.URL.RequestURI()
	name = url + variant(page.Header, r)
	if name != url {
		// A signpost under the URL alone. It only says which headers matter.
		s.set(place{url, url, &Copy{Header: page.Header}})
	}
	s.set(place{name, url, page})
	return name
}

func (s *shelf) set(p place) {
	if old, ok := s.places[p.name]; ok {
		s.remove(old)
	}
	if p.size() > s.room {
		return // otherwise it would throw out all the others, and itself
	}
	s.places[p.name] = s.order.PushFront(p)
	s.used += p.size()
	for s.used > s.room {
		s.remove(s.order.Back())
	}
}

func (s *shelf) remove(e *list.Element) {
	p := s.order.Remove(e).(place)
	delete(s.places, p.name)
	s.used -= p.size()
}

// purge removes all copies of a page, in all languages.
func (s *shelf) purge(url string) {
	for _, e := range s.places {
		if e.Value.(place).url == url {
			s.remove(e)
		}
	}
}
