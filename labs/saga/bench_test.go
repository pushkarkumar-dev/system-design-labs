// What the coordinator costs. The shops answer at once here, so all the time is
// spent on its own work.
//
//	go test -run '^$' -bench . -benchmem
//
// An order writes five lines, and each one has to be safe on the disk before the
// next call goes out. The file is in the temp folder: set TMPDIR to choose
// another disk.
package saga_test

import (
	"context"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/orderlog"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/shops"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v0"
	"github.com/pushkar1005/system-design-labs/labs/saga/pkg/v2"
)

// yes is a shop that never makes trouble and remembers nothing.
type yes string

func (y yes) Name() string                                            { return string(y) }
func (y yes) Do(context.Context, shops.Order, string) (string, error) { return "receipt", nil }
func (y yes) Undo(context.Context, string) error                      { return nil }
func (y yes) Cancel(context.Context, string) error                    { return nil }

var steps = []shops.Step{yes("stock"), yes("card"), yes("parcel")}

func BenchmarkOrderWithoutLog(b *testing.B) {
	for i := 0; i < b.N; i++ {
		v0.Run(context.Background(), steps, shops.Order{ID: "order", Price: 40})
	}
}

func BenchmarkOrderWithLogInMemory(b *testing.B) { orders(b, &orderlog.Memory{}) }

func BenchmarkOrderWithLogOnDisk(b *testing.B) {
	file, err := orderlog.OpenFile(filepath.Join(b.TempDir(), "orders.log"))
	if err != nil {
		b.Fatal(err)
	}
	defer file.Close()
	orders(b, file)
}

func orders(b *testing.B, disk orderlog.Disk) {
	log, err := orderlog.Open(disk)
	if err != nil {
		b.Fatal(err)
	}
	coordinator := v2.New(log, steps)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		state, err := coordinator.Run(context.Background(), shops.Order{ID: strconv.Itoa(i), Price: 40})
		if state != shops.Done || err != nil {
			b.Fatal(state, err)
		}
	}
}
