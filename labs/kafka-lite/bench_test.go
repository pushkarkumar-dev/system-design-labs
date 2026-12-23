// Benchmarks for the versions of the log. Run them from the root of the repo:
//
//	node tools/bench-run.mjs kafka-lite --machine <name>
//
// The numbers belong to one machine and its disk, so there are none here.
package bench_test

import (
	"fmt"
	"path/filepath"
	"testing"

	"dev.pushkar/kafka-lite/pkg/broker"
)

func check(b *testing.B, err error) {
	if err != nil {
		b.Fatal(err)
	}
}

func appendAll(b *testing.B, log broker.Log, bytes int) {
	payload := make([]byte, bytes)
	b.SetBytes(int64(bytes))
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		_, err := log.Append(payload)
		check(b, err)
	}
}

func BenchmarkAppendV0(b *testing.B) {
	appendAll(b, broker.NewMemLog(), 1024)
}

// One flush for each message, for 8 and for 64: this is what waiting is for.
func BenchmarkAppendV1(b *testing.B) {
	for _, every := range []int64{1, 8, 64} {
		b.Run(fmt.Sprintf("flush-every-%d", every), func(b *testing.B) {
			log, err := broker.OpenFileLog(filepath.Join(b.TempDir(), "log"), every)
			check(b, err)
			defer log.Close()
			appendAll(b, log, 1024)
		})
	}
}

// One message near the end of 10,000. v1 steps over all messages before it,
// v2 looks into its index.
func BenchmarkReadOne(b *testing.B) {
	const messages = 10_000
	v1, err := broker.OpenFileLog(filepath.Join(b.TempDir(), "log"), messages)
	check(b, err)
	v2, err := broker.OpenSegmentLog(b.TempDir(), broker.Sizes{
		FlushEvery: messages, SegmentBytes: 1 << 20, IndexEvery: 4,
	})
	check(b, err)
	for _, v := range []struct {
		name string
		log  broker.Log
	}{{"v1", v1}, {"v2", v2}} {
		defer v.log.Close()
		for i := 0; i < messages; i++ {
			_, err := v.log.Append(make([]byte, 256))
			check(b, err)
		}
		b.Run(v.name, func(b *testing.B) {
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				_, err := v.log.Read(messages-100, 1)
				check(b, err)
			}
		})
	}
}

// Saving a place is one flush.
func BenchmarkCommitOffset(b *testing.B) {
	br, err := broker.OpenBroker(b.TempDir(), broker.DefaultConfig())
	check(b, err)
	defer br.Close()
	_, err = br.Produce("orders", 0, []byte("x"))
	check(b, err)
	id, err := br.JoinGroup("mail", "bench")
	check(b, err)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		check(b, br.Heartbeat("mail", id))
		check(b, br.CommitOffset(id, broker.Place{Group: "mail", Topic: "orders", Offset: int64(i % 2)}))
	}
}
