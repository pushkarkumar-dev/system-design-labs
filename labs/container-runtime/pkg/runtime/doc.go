// Package runtime runs a command in a container, in four versions.
//
// A container is a normal process with walls around it. Every version adds one
// wall, and version 3 is a small runc:
//
//	v0     No wall. The command sees everything and may do everything.
//	v1.go  What it sees: its own list of processes, its own hostname.
//	       But it can still use up the whole machine.
//	v2.go  How much it may use: memory, processes, CPU.
//	       But its files are still the files of the host.
//	v3.go  Which files it has: those of an image. What it changes goes into a
//	       folder of its own.
//
// container.go is the frame: the half that runs outside, and the half that runs
// inside. Both only make a list of requests to the kernel (steps.go). linux.go
// sends them to a real Linux. paper.go writes them down as shell commands, on
// every computer. The tests have a small Linux of their own (toy_test.go).
package runtime
