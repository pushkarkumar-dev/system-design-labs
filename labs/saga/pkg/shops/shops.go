// Package shops has the three services that every order needs: the stock, the
// card and the parcel. Each one keeps its own books and knows nothing about the
// others. They are other programs, so they go on when the coordinator crashes.
//
// They can also make trouble on demand. So the tests, the demo and the page can
// show what each version of the coordinator does about it.
package shops

import (
	"context"
	"errors"
	"fmt"
	"sync"
)

// Order is one item for one customer.
type Order struct {
	ID    string `json:"id"`
	Price int    `json:"price"`
}

// State is what has become of an order.
type State string

const (
	Open         State = "open" // the coordinator works on it, or it has crashed
	Done         State = "done"
	Undone       State = "undone"
	NeedsAPerson State = "needs a person" // something could not be undone
)

// Step is one shop, as the coordinator sees it.
type Step interface {
	Name() string

	// Do asks the shop to do its part of the order. It gives back a receipt.
	// The key is a name for this one call. When the shop knows the key already,
	// it does nothing and gives the old receipt. Without a key every call counts.
	Do(ctx context.Context, order Order, key string) (receipt string, err error)

	// Undo takes back what was done for this receipt.
	Undo(ctx context.Context, receipt string) error

	// Cancel takes back what was done under this key. When nothing was done, that
	// is fine too. From now on the shop refuses the key.
	Cancel(ctx context.Context, key string) error
}

var (
	// ErrNo means that the shop has said no.
	ErrNo = errors.New("the shop says no")
	// ErrNoAnswer means that nobody can know what has happened.
	ErrNoAnswer = errors.New("no answer")
)

// Trouble is what can happen to one call.
type Trouble string

const (
	Fine       Trouble = ""
	SaysNo     Trouble = "says no"
	Away       Trouble = "away"        // nothing happens, and there is no answer
	LostAnswer Trouble = "lost answer" // it happens, but there is no answer
)

// Shop is one of the three services.
type Shop struct {
	name  string
	limit int             // when this much is taken, it says no
	needs func(Order) int // how much one order takes

	mu       sync.Mutex
	receipts map[string]int    // receipt: how much was taken for it
	last     int               // number of the last receipt
	keys     map[string]string // key: its receipt, or "" when it was cancelled
	onDo     []Trouble
	onUndo   []Trouble

	// Moment is called right before and right after each call. The tests pull the
	// plug of the coordinator there.
	Moment func(name string)
}

func newShop(name string, limit int, needs func(Order) int) *Shop {
	return &Shop{
		name: name, limit: limit, needs: needs,
		receipts: map[string]int{}, keys: map[string]string{},
		Moment: func(string) {},
	}
}

func (s *Shop) Name() string { return s.name }

func (s *Shop) Do(ctx context.Context, order Order, key string) (receipt string, err error) {
	err = s.call(ctx, s.name, &s.onDo, func() (err error) {
		receipt, err = s.do(order, key)
		return err
	})
	if err != nil {
		return "", err
	}
	return receipt, nil
}

func (s *Shop) Undo(ctx context.Context, receipt string) error {
	return s.call(ctx, "undo "+s.name, &s.onUndo, func() error {
		delete(s.receipts, receipt)
		return nil
	})
}

func (s *Shop) Cancel(ctx context.Context, key string) error {
	return s.call(ctx, "undo "+s.name, &s.onUndo, func() error {
		delete(s.receipts, s.keys[key])
		s.keys[key] = "" // a Do that arrives late must not work any more
		return nil
	})
}

func (s *Shop) do(order Order, key string) (receipt string, err error) {
	if receipt, known := s.keys[key]; known {
		if receipt == "" {
			return "", fmt.Errorf("%w: this was cancelled", ErrNo)
		}
		return receipt, nil
	}
	if s.taken()+s.needs(order) > s.limit {
		return "", fmt.Errorf("%w: %d of %d are taken", ErrNo, s.taken(), s.limit)
	}
	s.last++
	receipt = fmt.Sprintf("%s-%d", s.name, s.last)
	s.receipts[receipt] = s.needs(order)
	if key != "" {
		s.keys[key] = receipt
	}
	return receipt, nil
}

// call lets the trouble happen that was ordered for this call.
func (s *Shop) call(ctx context.Context, name string, troubles *[]Trouble, work func() error) error {
	s.Moment("before " + name)
	defer s.Moment("after " + name)
	s.mu.Lock()
	defer s.mu.Unlock()

	trouble := Fine
	if len(*troubles) > 0 {
		trouble = (*troubles)[0]
		*troubles = (*troubles)[1:]
	}
	if trouble == Away || ctx.Err() != nil {
		return ErrNoAnswer
	}
	if trouble == SaysNo {
		return ErrNo
	}
	err := work()
	if trouble == LostAnswer {
		return ErrNoAnswer
	}
	return err
}

// OnDo makes trouble for the next calls of Do, one for each call.
func (s *Shop) OnDo(troubles ...Trouble) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onDo = append(s.onDo, troubles...)
}

// OnUndo does the same for Undo and Cancel.
func (s *Shop) OnUndo(troubles ...Trouble) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onUndo = append(s.onUndo, troubles...)
}

// Forget ends all the trouble that was ordered.
func (s *Shop) Forget() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onDo, s.onUndo = nil, nil
}

// Taken is what the shop has given out and not got back.
func (s *Shop) Taken() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.taken()
}

func (s *Shop) taken() int {
	sum := 0
	for _, amount := range s.receipts {
		sum += amount
	}
	return sum
}

// Shops are the three of them.
type Shops struct{ Stock, Card, Parcel *Shop }

// New opens the shops: 3 items on the shelf, 100 on the card of the customer,
// and room for 10 parcels in the van.
func New() *Shops {
	one := func(Order) int { return 1 }
	return &Shops{
		Stock:  newShop("stock", 3, one),
		Card:   newShop("card", 100, func(o Order) int { return o.Price }),
		Parcel: newShop("parcel", 10, one),
	}
}

func (s *Shops) All() []*Shop { return []*Shop{s.Stock, s.Card, s.Parcel} }

// Steps is the order in which they are asked. The parcel comes last. Once it has
// left the house, nobody can take it back.
func (s *Shops) Steps() []Step { return []Step{s.Stock, s.Card, s.Parcel} }

// String is what has really happened, for example "stock 1, card 40, parcel 1".
func (s *Shops) String() string {
	return fmt.Sprintf("stock %d, card %d, parcel %d", s.Stock.Taken(), s.Card.Taken(), s.Parcel.Taken())
}
