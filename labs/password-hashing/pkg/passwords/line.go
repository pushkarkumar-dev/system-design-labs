package passwords

// Line lets a few hashes run at the same time. Everybody else waits for a place.
//
// What is hard for the thief is hard for your own server too. When 100 people log in at nine
// o'clock, 100 hashes need 100 blocks of memory: with 64 MiB each, more than 6 GB. With eight
// places it is half a GB, and the last ones wait a moment.
type Line struct {
	Hasher
	places chan struct{}
}

func NewLine(hasher Hasher, places int) Line {
	return Line{hasher, make(chan struct{}, places)}
}

func (l Line) Hash(password string) (string, error) {
	l.places <- struct{}{} // waits until a place is free
	defer func() { <-l.places }()
	return l.Hasher.Hash(password)
}

func (l Line) Check(password, row string) bool {
	l.places <- struct{}{}
	defer func() { <-l.places }()
	return l.Hasher.Check(password, row)
}
