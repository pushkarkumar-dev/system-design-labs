package faas

import "time"

// The price of AWS Lambda, as an example: x86, US East, the first price step.
const (
	dollarsPerGBSecond = 0.0000166667
	dollarsPerCall     = 0.0000002
)

// Bill adds up what a customer pays: memory multiplied by time, and a little for
// every call.
type Bill struct {
	Calls     int
	GBSeconds float64
}

// add puts one call on the bill. Every call is rounded up to a full millisecond:
// 1.1 ms costs as much as 2 ms.
func (b *Bill) add(took time.Duration, memoryMB int) {
	ms := (took + time.Millisecond - 1) / time.Millisecond
	gb := float64(memoryMB) / 1024
	seconds := float64(ms) / 1000
	b.Calls++
	b.GBSeconds += gb * seconds
}

func (b Bill) Dollars() float64 {
	return b.GBSeconds*dollarsPerGBSecond + float64(b.Calls)*dollarsPerCall
}
