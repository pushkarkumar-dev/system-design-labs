package versions

import (
	"slices"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

// Order1 is the order in all the stories.
var Order1 = shops.Order{ID: "order-1", Price: 40}

// Story is one thing that can go wrong. Play ends with what the customer or the
// log says about the order. What has really happened is in the shops.
type Story struct {
	Name string
	Play func(w *World) shops.State
}

var Stories = []Story{
	{"all three shops say yes", func(w *World) shops.State {
		return w.Order(Order1)
	}},
	{"the parcel shop says no", func(w *World) shops.State {
		w.Parcel.OnDo(shops.SaysNo)
		return w.Order(Order1)
	}},
	{"the plug is pulled after the line about the card", func(w *World) shops.State {
		w.Pull = "before parcel"
		return orderAndRestart(w)
	}},
	{"the plug is pulled between the card and its line", func(w *World) shops.State {
		w.Pull = "after card"
		return orderAndRestart(w)
	}},
	{"the plug is pulled on the way back, after the refund", func(w *World) shops.State {
		w.Parcel.OnDo(shops.SaysNo)
		w.Pull = "before undo stock"
		return orderAndRestart(w)
	}},
	{"the card is charged, but the answer gets lost", func(w *World) shops.State {
		w.Card.OnDo(shops.LostAnswer)
		return w.Order(Order1)
	}},
	{"the card service is away for one call", func(w *World) shops.State {
		w.Card.OnDo(shops.Away)
		return w.Order(Order1)
	}},
	{"the parcel shop says no, and the refund gets no answer", func(w *World) shops.State {
		w.Parcel.OnDo(shops.SaysNo)
		w.Card.OnUndo(shops.Away)
		return w.Order(Order1)
	}},
	{"no refund for a long time, and later somebody sends the order again", func(w *World) shops.State {
		w.Parcel.OnDo(shops.SaysNo)
		w.Card.OnUndo(slices.Repeat([]shops.Trouble{shops.Away}, 10)...)
		w.Order(Order1)
		w.Card.Forget()
		return w.Order(Order1)
	}},
	{"the customer presses the button twice", func(w *World) shops.State {
		w.Order(Order1)
		return w.Order(Order1)
	}},
}

func orderAndRestart(w *World) shops.State {
	state := w.Order(Order1)
	w.Restart()
	if w.log == nil {
		return state
	}
	return w.State(Order1.ID)
}
