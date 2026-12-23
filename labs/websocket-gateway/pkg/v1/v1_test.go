package v1

import "testing"

// Nobody empties this queue. To say something must not wait all the same.
func TestAFullQueueHoldsUpNobody(t *testing.T) {
	room := &Room{}
	cat := NewMember("cat")
	room.Join(cat) // the first event in the queue
	for range QueueSize + 9 {
		room.Say("ann", "tea?")
	}
	if len(cat.Queue) != QueueSize || cat.missed != 10 {
		t.Errorf("%d in the queue, %d missed", len(cat.Queue), cat.missed)
	}
}

func TestOneRoomDoesNotHearTheOther(t *testing.T) {
	g := &Gateway{}
	ann, bob := NewMember("ann"), NewMember("bob")
	g.rooms.Get("tea").Join(ann)
	g.rooms.Get("coffee").Join(bob)
	g.rooms.Get("tea").Say("ann", "tea?")
	if len(ann.Queue) != 2 || len(bob.Queue) != 1 {
		t.Errorf("ann heard %d events, bob %d", len(ann.Queue), len(bob.Queue))
	}
}
