// The resolver as a server. Try it with
//
//	go run ./cmd/server -world small
//	dig @127.0.0.1 -p 5300 www.example.com
//
// and look at what it prints. Without "-world small" it asks the real name
// servers of the Internet, starting at the root.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/dns"
	"github.com/pushkar1005/system-design-labs/labs/dns-resolver/pkg/world"
)

func main() {
	version := flag.Int("version", 2, "0, 1 or 2")
	which := flag.String("world", "real", "real: the Internet. small: a few names inside this program")
	port := flag.Int("port", 5300, "for questions, UDP and TCP")
	admin := flag.Int("admin", 5380, "for a look into the notebook, HTTP")
	flag.Parse()
	if *version < 0 || *version > 2 {
		log.Fatal("there are the versions 0, 1 and 2")
	}

	r := dns.New(*version, dns.Internet, dns.RootServers)
	if *which == "small" {
		r = dns.New(*version, world.New().Network, world.Root)
	}

	// Only this computer may ask. A resolver that answers the whole world is used
	// to flood others: the question is small, the reply is large, and the address
	// of the sender is easy to forge.
	udp, err := net.ListenPacket("udp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	tcp, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	go answerUDP(udp, r)
	go answerTCP(tcp, r)
	log.Printf("version %d, world: %s. Try: dig @127.0.0.1 -p %d www.example.com", *version, *which, *port)
	log.Fatal(http.ListenAndServe(fmt.Sprintf("127.0.0.1:%d", *admin), adminPages(r)))
}

func answerUDP(conn net.PacketConn, r *dns.Resolver) {
	atOnce := make(chan struct{}, 1000)
	buffer := make([]byte, 65535)
	for {
		n, client, err := conn.ReadFrom(buffer)
		if err != nil {
			return
		}
		question := append([]byte{}, buffer[:n]...)
		atOnce <- struct{}{}
		go func() {
			defer func() { <-atOnce }()
			if reply := r.Serve(question, false); reply != nil {
				conn.WriteTo(reply, client)
			}
		}()
	}
}

func answerTCP(listener net.Listener, r *dns.Resolver) {
	for {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		go func() {
			defer conn.Close()
			for {
				conn.SetDeadline(time.Now().Add(20 * time.Second))
				question, err := dns.Read(conn, true)
				if err != nil {
					return
				}
				reply := r.Serve(question, true)
				if reply == nil || dns.Write(conn, reply, true) != nil {
					return
				}
			}
		}()
	}
}

func adminPages(r *dns.Resolver) http.Handler {
	pages := http.NewServeMux()
	show := func(path string, value func() any) {
		pages.HandleFunc("GET "+path, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(value())
		})
	}
	show("/health", func() any { return map[string]string{"status": "ok"} })
	show("/stats", func() any { return r.Stats() })
	show("/notes", func() any { return r.Notes() })
	pages.HandleFunc("DELETE /notes", func(w http.ResponseWriter, _ *http.Request) {
		r.Forget()
		w.WriteHeader(http.StatusNoContent)
	})
	return pages
}
