// Package ring answers one question: which server has this key?
//
// There are four versions. All of them take the same servers and the same keys:
//
//	v0.go  Remainder  hash(key) % number of servers.
//	                  One more server, and most keys belong somewhere else.
//	v1.go  Ring       Servers and keys stand on a circle. One more server takes
//	                  keys from one neighbour only. But the pieces of the circle
//	                  are very unequal, and a dead server leaves all its keys to
//	                  one neighbour.
//	v2.go  VNodeRing  Every server stands on the circle 100 times. That evens
//	                  out the pieces. But every key is on one server only.
//	v3.go  CopyRing   The next server on the circle has a copy.
//
// cluster.go plays the servers with their data. It shows what a version does to
// a cache when a server joins or dies.
//
// Nothing in here is safe for several goroutines at once. The program in
// cmd/server puts a lock around it.
package ring

import (
	"crypto/md5"
	"encoding/binary"
)

// Node is a server. Its name decides which keys it gets, not its address: a
// server that comes back with a new address keeps its keys.
type Node struct {
	Name   string
	Weight int // 2: twice as big as the others. 0 counts as 1. Only v2 and v3 use it.
}

// Router is what all four versions can do.
type Router interface {
	Add(n Node)
	Remove(name string)
	Owner(key string) string // "" as long as there is no server
}

// Hash turns a text into a number from 0 to 4,294,967,295: the first four bytes
// of its MD5. Every client has to get the same number for the same text, today
// and after a restart. Go's hash/maphash does not promise that: it starts with
// another seed in every program.
func Hash(text string) uint32 {
	sum := md5.Sum([]byte(text))
	return binary.BigEndian.Uint32(sum[:4])
}
