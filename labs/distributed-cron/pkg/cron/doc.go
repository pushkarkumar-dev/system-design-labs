// Package cron is a cron for several machines, in four versions.
//
// Cron does things at fixed times. On one machine it does nothing while that
// machine is down. So we let three of them run, and all three want to send the
// report at nine. The versions differ in how they agree:
//
//	v0.go  Nobody agrees on anything. One report goes out three times.
//	v1.go  Only the node with the lease works. While nobody has it, a report is lost.
//	v2.go  What is done gets written down, and the next one catches up. Now a
//	       report can go out twice, when a node freezes and wakes up again.
//	v3.go  Every report has a key. The mailbox takes a key only once.
//
// when.go understands "0 9 * * 1". store.go is what the nodes share. node.go is
// the loop around the versions. http.go is for nodes on different machines.
//
// All of it uses the normal clock of Go. The tests turn that clock by hand
// (testing/synctest), so a day in a test takes no time.
package cron
