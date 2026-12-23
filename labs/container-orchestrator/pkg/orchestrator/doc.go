// Package orchestrator is a small container orchestrator in four versions.
//
// Somebody says what is wanted: three pods with the image shop:1. A robot reads
// that, looks at what really runs, and starts and stops pods until the two are
// the same. The versions are four robots for the same cluster:
//
//	v0.go  reacts to messages. A message that gets lost is never repaired.
//	v1.go  compares what is wanted with what runs. An update is an outage.
//	v2.go  updates in steps, inside two limits. It looks at everything, always.
//	v3.go  is told where something changed, and compares only there.
//
// cluster.go is the world they work in: nodes, pods, and the line on which
// changes are told. The pods are not real programs. queue.go belongs to v3.
//
// All of it uses the normal clock of Go. The tests turn that clock by hand
// (testing/synctest), so a minute in a test takes no time.
package orchestrator
