package orderlog

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
)

var order = shops.Order{ID: "order-1", Price: 40}

func open(t *testing.T, path string) *Log {
	t.Helper()
	file, err := OpenFile(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { file.Close() })
	log, err := Open(file)
	if err != nil {
		t.Fatal(err)
	}
	return log
}

func TestTheSameLinesMakeTheSamePast(t *testing.T) {
	path := filepath.Join(t.TempDir(), "orders.log")
	steps := shops.New().Steps()

	log := open(t, path)
	log.Begin(order)
	log.Done(order, steps[0], "stock-1", nil)
	log.Done(order, steps[1], "card-1", nil)
	log.Done(order, steps[2], "", shops.ErrNo)
	log.Undone(order, steps[1], nil)
	log.Undone(order, steps[0], errors.New("the lights are out"))
	log.End(order, shops.NeedsAPerson)

	log = open(t, path)
	past, err := log.Begin(order)
	if err != nil {
		t.Fatal(err)
	}
	if past.Done["stock"] != "stock-1" || past.Done["card"] != "card-1" || past.Failed != "parcel" ||
		!past.Undone["card"] || past.Undone["stock"] || past.State != shops.NeedsAPerson {
		t.Fatalf("got %+v", past)
	}
	if left := log.Unfinished(); len(left) != 1 || left[0] != order {
		t.Fatalf("left to do: %v", left)
	}
}

// The plug was pulled while the last line was on its way to the disk.
func TestHalfALineIsThrownAway(t *testing.T) {
	path := filepath.Join(t.TempDir(), "orders.log")
	log := open(t, path)
	log.Begin(order)
	file, _ := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
	file.WriteString(`{"order":"order-1","what":"do`)
	file.Close()

	log = open(t, path)
	if err := log.Done(order, shops.New().Card, "card-1", nil); err != nil {
		t.Fatal(err)
	}
	_, events := open(t, path).Look(order.ID)
	if len(events) != 2 || events[1].Receipt != "card-1" {
		t.Fatalf("got %+v", events)
	}
}

// Half a line in the middle is something else: a line that was safe has gone bad.
// To go on would mean to guess.
func TestADamagedLineIsAnError(t *testing.T) {
	disk := &Memory{}
	disk.Append([]byte(`{"order":"order-1","what":"begin","price":40}`))
	disk.Append([]byte(`{"order":"order-1","what":"do`))
	disk.Append([]byte(`{"order":"order-1","what":"end","state":"done"}`))
	if _, err := Open(disk); err == nil {
		t.Fatal("nobody has noticed")
	}
}

func TestOneNumberIsOneOrder(t *testing.T) {
	log, _ := Open(&Memory{})
	log.Begin(order)
	if _, err := log.Begin(shops.Order{ID: order.ID, Price: 50}); err == nil {
		t.Fatal("two orders have the same number")
	}
}
