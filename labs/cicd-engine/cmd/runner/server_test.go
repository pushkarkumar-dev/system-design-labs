package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

func TestTheServer(t *testing.T) {
	server := httptest.NewServer(routes(cicd.NewCached(cicd.Shell, 3)))
	defer server.Close()
	post := func(body string) (got answer, status int) {
		t.Helper()
		res, err := http.Post(server.URL+"/pipelines", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode == 200 {
			if err := json.NewDecoder(res.Body).Decode(&got); err != nil {
				t.Fatal(err)
			}
		}
		return got, res.StatusCode
	}

	pipeline := `{"name":"two","steps":[{"name":"build","command":"echo built"},{"name":"ship","command":"cat needs/build","needs":["build"]}]}`
	first, _ := post(pipeline)
	second, _ := post(pipeline)
	if first.Status != cicd.Passed || first.Steps[1].Output != "built\n" || first.Steps[1].Cached {
		t.Errorf("the first run: %+v", first)
	}
	if !second.Steps[0].Cached || !second.Steps[1].Cached || second.ID == first.ID {
		t.Errorf("the second run: %+v", second)
	}

	res, err := http.Get(server.URL + "/pipelines/" + first.ID)
	if err != nil {
		t.Fatal(err)
	}
	var again answer
	if err := json.NewDecoder(res.Body).Decode(&again); err != nil || again.ID != first.ID || again.Steps[1].Output != "built\n" {
		t.Errorf("read again: %v, %+v", err, again)
	}
	res.Body.Close()

	for _, bad := range []string{`{`, `{"steps":[{"name":"a","needs":["a"]}]}`, `{"steps":[{"name":"a","needs":["b"]}]}`} {
		if _, status := post(bad); status != 400 {
			t.Errorf("%s got a %d", bad, status)
		}
	}
	if res, _ := http.Get(server.URL + "/pipelines/99"); res.StatusCode != 404 {
		t.Errorf("a report that does not exist got a %d", res.StatusCode)
	}
}

// ask sends a small pipeline, and says what came back and how many commands ran.
func ask(listen, host, kind string) (status, ran int) {
	engine := cicd.NewSequential(func(_ context.Context, step cicd.Step, _ map[string]string) cicd.Result {
		ran++
		return cicd.Result{Step: step.Name, Status: cicd.Passed}
	})
	r := httptest.NewRequest("POST", "/pipelines", strings.NewReader(`{"steps":[{"name":"a","command":"id"}]}`))
	r.Host = host
	if kind != "" {
		r.Header.Set("Content-Type", kind)
	}
	w := httptest.NewRecorder()
	guard(listen, routes(engine)).ServeHTTP(w, r)
	return w.Code, ran
}

// A website may send these to another address without asking.
func TestOnlyJSONIsRun(t *testing.T) {
	for _, kind := range []string{"", "text/plain", "text/plain;charset=UTF-8", "application/x-www-form-urlencoded", "multipart/form-data"} {
		if status, ran := ask("127.0.0.1:8090", "localhost:8090", kind); status != 415 || ran != 0 {
			t.Errorf("%q got a %d, and %d commands ran", kind, status, ran)
		}
	}
	for _, kind := range []string{"application/json", "application/json; charset=utf-8"} {
		if status, ran := ask("127.0.0.1:8090", "localhost:8090", kind); status != 200 || ran != 1 {
			t.Errorf("%q got a %d, and %d commands ran", kind, status, ran)
		}
	}
}

func TestAForeignHostIsRefused(t *testing.T) {
	for _, host := range []string{"example.com", "example.com:8090", "localhost.example.com:8090", "127.0.0.1.example.com"} {
		for _, listen := range []string{"127.0.0.1:8090", "localhost:8090", "[::1]:8090"} {
			if status, ran := ask(listen, host, "application/json"); status != 403 || ran != 0 {
				t.Errorf("%s on %s got a %d, and %d commands ran", host, listen, status, ran)
			}
		}
	}
	for _, host := range []string{"localhost", "localhost:8090", "127.0.0.1", "127.0.0.1:1234", "[::1]", "[::1]:8090"} {
		if status, ran := ask("127.0.0.1:8090", host, "application/json"); status != 200 || ran != 1 {
			t.Errorf("%s got a %d, and %d commands ran", host, status, ran)
		}
	}
	// who opens the server to others has other names for it
	if status, _ := ask(":8090", "build.example.com", "application/json"); status != 200 {
		t.Errorf("an open server got a %d", status)
	}
}
