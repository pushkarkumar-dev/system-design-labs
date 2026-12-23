package main

import (
	"path/filepath"
	"strings"
	"testing"
)

const want = `
v0  the minute in which a sale arrives
    12:00 to 12:01  2 sales, sum 30
    12:01 to 12:02  3 sales, sum 120
    12:02 to 12:03  3 sales, sum 210

v1  the minute in which it happened
    12:00 to 12:01  2 sales, sum 30
    too late: 40 from 12:00:58
    12:01 to 12:02  3 sales, sum 140
    too late: 80 from 12:00:30
    12:02 to 12:03  1 sales, sum 70

v2  with a watermark, 5 seconds behind the newest sale
    12:00 to 12:01  3 sales, sum 70
    12:01 to 12:02  3 sales, sum 140
    too late: 80 from 12:00:30
    12:02 to 12:03  1 sales, sum 70

v2  the same, but it crashes after the fifth sale
    12:00 to 12:01  3 sales, sum 70
    12:01 to 12:02  1 sales, sum 60
    12:02 to 12:03  1 sales, sum 70

v3  the same crash, with a checkpoint
    12:00 to 12:01  3 sales, sum 70
    12:01 to 12:02  3 sales, sum 140
    12:02 to 12:03  1 sales, sum 70
    too late: 80 from 12:00:30
`

func TestDemo(t *testing.T) {
	var out strings.Builder
	if err := demo(&out, filepath.Join(t.TempDir(), "checkpoint.json")); err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(out.String(), want) {
		t.Errorf("the demo prints\n%s", out.String())
	}
}
