package obs

// Alarm looks at the bars from time to time: were too many of the new requests
// slow?
//
// The bars only ever go up. An alarm that looks at them alone rings for ever
// after one bad minute, and stays silent in a bad minute after a good month.
// So it counts what came in since its last look.
type Alarm struct {
	bars    *Histogram
	service string
	than    float64
	share   float64
	slow    int // both as they were at the last look
	all     int
}

// NewAlarm rings when at least this share of the new requests (0.01 is one in a
// hundred) took longer than a border of the bars.
func NewAlarm(bars *Histogram, service string, than, share float64) (*Alarm, error) {
	slow, all, err := bars.Slower(service, than)
	if err != nil {
		return nil, err // a limit between two borders could never ring
	}
	return &Alarm{bars, service, than, share, slow, all}, nil
}

// Look says if the alarm rings now.
func (a *Alarm) Look() bool {
	slow, all, _ := a.bars.Slower(a.service, a.than)
	newSlow := slow - a.slow
	newAll := all - a.all
	a.slow, a.all = slow, all
	return newAll > 0 && float64(newSlow) >= a.share*float64(newAll)
}
