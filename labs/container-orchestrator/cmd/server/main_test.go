package main

import (
	"net/http/httptest"
	"strings"
	"testing"

	o "github.com/pushkar1005/system-design-labs/labs/container-orchestrator/pkg/orchestrator"
)

const shop = `{"metadata":{"name":"shop"},"spec":{"replicas":3,
	"strategy":{"rollingUpdate":{"maxSurge":2,"maxUnavailable":1}},
	"template":{"spec":{"containers":[{"name":"shop","image":"shop:1"}]}}}}`

func TestTheServerSpeaksKubernetes(t *testing.T) {
	cluster := o.NewCluster(o.Node{Name: "n1", Capacity: o.Resources{CPU: 4000, MemoryMB: 4096}})
	h := handler(cluster)
	const all, one = "/apis/apps/v1/namespaces/default/deployments", "/apis/apps/v1/namespaces/default/deployments/shop"
	const pods = "/api/v1/namespaces/default/pods"

	for _, step := range []struct {
		method, path, body string
		code               int
		contains           string
	}{
		{"GET", one, "", 404, `"NotFound"`},
		{"POST", all, shop, 201, `"maxSurge":2,"maxUnavailable":1`},
		{"POST", all, shop, 409, `"AlreadyExists"`},
		{"PUT", one, strings.Replace(shop, "shop:1", "shop:2", 1), 200, `"image":"shop:2"`},
		{"POST", all, `{`, 400, `"BadRequest"`},
		{"POST", all, `{"metadata":{"name":"x"}}`, 422, `exactly one container`},
		{"POST", all, strings.Replace(shop, `"replicas":3`, `"replicas":-3`, 1), 409, ""},
		{"GET", pods + "?labelSelector=app%3Dshop", "", 200, `"name":"shop-1"`},
		{"GET", pods + "?labelSelector=app%3Dother", "", 200, `"items":[]`},
		{"DELETE", pods + "/shop-1", "", 200, `"Success"`},
		{"DELETE", pods + "/shop-1", "", 404, `"NotFound"`},
		{"DELETE", one, "", 200, `"Success"`},
		{"GET", one, "", 404, `"NotFound"`},
	} {
		if step.path == pods+"?labelSelector=app%3Dshop" {
			cluster.Start(cluster.Wanted("shop")) // there is no robot in this test
			for range 3 {
				cluster.Tick()
			}
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(step.method, step.path, strings.NewReader(step.body)))
		if w.Code != step.code || !strings.Contains(w.Body.String(), step.contains) {
			t.Errorf("%s %s: %d %s, want %d with %s", step.method, step.path, w.Code, w.Body, step.code, step.contains)
		}
	}
	if d := cluster.Wanted("shop"); d.Replicas != 0 {
		t.Errorf("deleted, but still wanted: %+v", d)
	}
}
