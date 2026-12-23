//go:build unix

// Command freeze stops a real program in the middle of its work, and lets it go
// on later. From outside, that is the same as a long pause of the garbage
// collector, or a virtual machine that moves to another computer.
//
// Every version gets three nodes, which are three real processes. When a report
// is due, the node that makes it is stopped (SIGSTOP). It wakes up when the
// lease has run out and another node had time to do the work. Then the mails for
// this one report are counted.
//
//	go run ./cmd/freeze      takes about 20 seconds
package main

import (
	"context"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/distributed-cron/pkg/cron"
)

const (
	every = 15 * time.Second // between two reports
	work  = 2 * time.Second  // to make one
	lease = 3 * time.Second
)

func main() {
	if len(os.Args) == 4 {
		node(os.Args[1], os.Args[2], os.Args[3])
		return
	}
	tick := time.Now().Add(3 * time.Second).Truncate(every).Add(every)
	fmt.Printf("the report is due at %s, please wait\n", tick.Format(time.TimeOnly))
	var results [4]string
	var all sync.WaitGroup
	for version := range results {
		all.Go(func() { results[version] = try(version, tick) })
	}
	all.Wait()
	fmt.Println(strings.Join(results[:], "\n"))
}

// node is one of the three processes.
func node(name, version, url string) {
	when, err := cron.Parse(fmt.Sprintf("*/%d * * * * *", int(every.Seconds())), time.UTC)
	if err != nil {
		log.Fatal(err)
	}
	remote := &cron.Remote{URL: url, HTTP: http.Client{Timeout: time.Second}}
	n := &cron.Node{
		Name: name, Store: remote, Mail: worker{remote},
		Jobs: []cron.Job{{Name: "report", When: when, Late: time.Minute}},
	}
	log.Fatal(n.Run(context.Background(), int(version[0]-'0')))
}

type worker struct{ cron.Mailbox }

func (w worker) Send(mail cron.Mail) bool {
	time.Sleep(work)
	return w.Mailbox.Send(mail)
}

// try runs one version and says how many mails there are for this tick.
func try(version int, tick time.Time) string {
	notes, err := cron.OpenNotes("")
	if err != nil {
		log.Fatal(err)
	}
	notes.LeaseTime = lease
	var inbox cron.Inbox
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	go http.Serve(listener, cron.Handler(notes, &inbox))

	nodes := make(map[string]*os.Process)
	for i := range 3 {
		name := fmt.Sprint("node-", i+1)
		cmd := exec.Command(os.Args[0], name, fmt.Sprint(version), "http://"+listener.Addr().String())
		cmd.Stderr = os.Stderr
		if err := cmd.Start(); err != nil {
			log.Fatal(err)
		}
		nodes[name] = cmd.Process
		defer cmd.Wait()
		defer cmd.Process.Kill()
	}

	time.Sleep(time.Until(tick) + work/2) // now somebody makes the report
	victim := notes.Holder()
	if version == 0 {
		victim = "node-1" // they have no lease, and all of them work
	}
	nodes[victim].Signal(syscall.SIGSTOP)
	time.Sleep(lease + 2*work)
	nodes[victim].Signal(syscall.SIGCONT)
	time.Sleep(2 * work)

	var from []string
	for _, mail := range inbox.Mails() {
		if mail.Tick.Equal(tick) {
			from = append(from, mail.From)
		}
	}
	return fmt.Sprintf("v%d: %s was frozen, mails for this report: %d, from %s", version, victim, len(from), strings.Join(from, ", "))
}
