// Package tests holds the page of the lab and the code of the lab together.
//
// page_cases.txt is written by the page's simulation: every call to the lock and
// the account, with the answer it got. Here the real locks get the same calls.
// After a change of the simulation, in the root of the repo:
//
//	node tools/labs_check.mjs dist-lock --write
package tests

import (
	"bufio"
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dist-lock/pkg/versions"
)

func TestThePageRunsTheSameLocks(t *testing.T) {
	file, err := os.Open("page_cases.txt")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()

	var bank versions.Bank
	var name string
	calls, cases := 0, 0
	lines := bufio.NewScanner(file)
	for n := 1; lines.Scan(); n++ {
		f := strings.Fields(lines.Text())
		if len(f) == 0 || f[0] == "#" {
			continue
		}
		var got string
		switch f[0] {
		case "case":
			name, cases = lines.Text()[5:], cases+1
			continue
		case "bank":
			v := number(t, f[1])
			bank = versions.All[v].Open()
			t.Cleanup(bank.Close)
			continue
		case "sleep":
			bank.Sleep(time.Duration(number(t, f[1])) * time.Millisecond)
			continue
		case "restart":
			bank.Restart()
			continue
		case "acquire":
			got = fmt.Sprintf("acquire %s %v", f[1], bank.Acquire(f[1]))
		case "release":
			got = fmt.Sprintf("release %s %v", f[1], bank.Release(f[1]))
		case "read":
			value, err := bank.Read(f[1])
			got = fmt.Sprintf("read %s %d", f[1], value)
			if err != nil {
				got = fmt.Sprintf("read %s refused", f[1])
			}
		case "save":
			ok := "ok"
			if bank.Save(f[1], number(t, f[2])) != nil {
				ok = "refused"
			}
			got = fmt.Sprintf("save %s %s %s", f[1], f[2], ok)
		case "balance":
			got = fmt.Sprintf("balance %d", bank.Balance())
		default:
			t.Fatalf("line %d: %q", n, lines.Text())
		}
		calls++
		if got != lines.Text() {
			t.Fatalf("%s, line %d: the page says %q, the code says %q", name, n, lines.Text(), got)
		}
	}
	if err := lines.Err(); err != nil {
		t.Fatal(err)
	}
	if cases < 16 {
		t.Fatalf("only %d cases", cases)
	}
	t.Logf("%d cases, %d calls, every answer the same", cases, calls)
}

func number(t *testing.T, s string) int {
	t.Helper()
	n, err := strconv.Atoi(s)
	if err != nil {
		t.Fatal(err)
	}
	return n
}
