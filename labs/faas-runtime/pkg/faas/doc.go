// Package faas runs functions for other people, in four versions.
//
// You bring two pieces of code. Init runs once and prepares something. Handle
// runs for every call. The runtime opens a room for your code when a call comes:
// a new process, that runs Init and then waits for work. That takes time, and
// the caller waits. It is called a cold start. The versions differ in when they
// open a room, and how:
//
//	v0.go  A new room for every call. Every caller waits for Init.
//	v1.go  A room stays open for a while and takes the next call. Many calls at
//	       the same moment still need many new rooms.
//	v2.go  A new room starts from a photo of a finished one. Init does not run.
//	       But all rooms remember the same things, also what should be secret.
//	v3.go  The function may change what must not be the same in two rooms.
//
// runtime.go is the frame around the versions, with the counters and the bill.
// process.go opens real rooms: every room is a process of its own, so a room
// that hangs can be killed, and one that crashes takes nobody with it.
package faas
