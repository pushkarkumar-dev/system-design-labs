// Package obs watches the requests of a small shop, in four versions.
//
// Every version gets the same finished Request. The question is how much of it
// to keep:
//
//   - v0 Average: adds it to a total. Two numbers for each service.
//   - v1 Histogram: raises the bar for its time. A row of numbers.
//   - v2 Log: writes one line about it.
//   - v3 Tracing: the bar and the line, tied together by an ID that travels
//     from service to service.
//
// A number says that something is wrong. A line says who. A trace says where.
//
// This is code to learn from. In a real service, use OpenTelemetry
// (go.opentelemetry.io/otel) and the Prometheus client.
package obs
