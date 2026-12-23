package broker

// Reader is one member of a group.
//
// It reads, does the work, and only then saves its place. A crash in between
// means that somebody does the last messages again. The other way round,
// nobody would do them.
type Reader struct {
	broker *Broker
	group  string
	topic  string
	id     string
}

func (b *Broker) NewReader(group, topic string) (*Reader, error) {
	id, err := b.JoinGroup(group, "reader")
	return &Reader{b, group, topic, id}, err
}

// Poll does the next messages of this reader: up to max of each partition.
// ErrNotMember and ErrNotOwner mean that it was silent for too long. Then
// others read its partitions, and it has to join again.
func (r *Reader) Poll(max int, work func(Message) error) error {
	if err := r.broker.Heartbeat(r.group, r.id); err != nil {
		return err
	}
	mine, err := r.broker.Assignment(r.group, r.id)
	if err != nil {
		return err
	}
	for _, partition := range mine {
		if err := r.poll(partition, max, work); err != nil {
			return err
		}
	}
	return nil
}

func (r *Reader) poll(partition, max int, work func(Message) error) error {
	place, err := r.broker.FetchOffset(r.group, r.topic, partition)
	if err != nil {
		return err
	}
	msgs, err := r.broker.Consume(r.topic, partition, place, max)
	if err != nil || len(msgs) == 0 {
		return err
	}
	for _, m := range msgs {
		if err := work(m); err != nil {
			return err
		}
	}
	next := place + int64(len(msgs))
	done := Place{r.group, r.topic, partition, next}
	return r.broker.CommitOffset(r.id, done)
}
