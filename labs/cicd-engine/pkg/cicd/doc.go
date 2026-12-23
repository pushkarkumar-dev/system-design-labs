// Package cicd runs the steps of a pipeline: commands that need the results
// of other commands. It has three versions, and all of them take the same
// pipeline and give the same results:
//
//   - v0, Sequential: one step after the other.
//   - v1, Parallel: a step starts as soon as the steps that it needs are done
//     and a worker is free. When one fails, the others are stopped.
//   - v2, Cached: like v1, but before a step runs, it looks for the result of an
//     old run with the same command, env, files and results of the steps that
//     it needs.
package cicd
