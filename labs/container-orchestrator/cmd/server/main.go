// Command server runs the cluster and one of the four robots, and lets other
// programs ask and order over HTTP. It understands the few requests of the real
// Kubernetes API that a deployment needs, so a normal Kubernetes client for Java
// can talk to it (see java-integration).
//
//	go run ./cmd/server -version 3
//
//	curl localhost:8080/api/v1/namespaces/default/pods
//	curl -X DELETE localhost:8080/api/v1/namespaces/default/pods/shop-1
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	o "github.com/pushkar1005/system-design-labs/labs/container-orchestrator/pkg/orchestrator"
)

func main() {
	addr := flag.String("addr", "localhost:8080", "address to listen on")
	version := flag.Int("version", 3, "which robot: 0, 1, 2 or 3")
	every := flag.Duration("every", 5*time.Second, "time between two looks of v1 and v2")
	flag.Parse()

	size := o.Resources{CPU: 4000, MemoryMB: 8192}
	cluster := o.NewCluster(o.Node{Name: "node-1", Capacity: size}, o.Node{Name: "node-2", Capacity: size})
	robot, err := o.NewRobot(*version, cluster, *every)
	if err != nil {
		log.Fatal(err)
	}
	ctx := context.Background()
	go cluster.Run(ctx)
	go robot.Run(ctx)
	go tell(ctx, cluster)

	log.Printf("robot v%d keeps order, http://%s", *version, *addr)
	log.Fatal(http.ListenAndServe(*addr, handler(cluster)))
}

// tell writes every change to the terminal.
func tell(ctx context.Context, cluster *o.Cluster) {
	changes, err := cluster.Watch(ctx)
	if err != nil {
		return
	}
	for change := range changes {
		if change.Pod == "" {
			log.Printf("%s: wanted now: %+v", change.Deployment, cluster.Wanted(change.Deployment))
		} else {
			log.Printf("%s: %s", change.Pod, change.Status)
		}
	}
}

const (
	deployments = "/apis/apps/v1/namespaces/{namespace}/deployments"
	pods        = "/api/v1/namespaces/{namespace}/pods"
)

func handler(cluster *o.Cluster) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("POST "+deployments, func(w http.ResponseWriter, r *http.Request) {
		save(cluster, w, r, http.StatusCreated)
	})
	mux.HandleFunc("PUT "+deployments+"/{name}", func(w http.ResponseWriter, r *http.Request) {
		save(cluster, w, r, http.StatusOK)
	})
	mux.HandleFunc("GET "+deployments+"/{name}", func(w http.ResponseWriter, r *http.Request) {
		if d := cluster.Wanted(r.PathValue("name")); d.Image == "" {
			fail(w, http.StatusNotFound, "NotFound", "no deployment "+d.Name)
		} else {
			answer(w, http.StatusOK, fromDeployment(d, cluster.Pods(d.Name), r.PathValue("namespace")))
		}
	})
	mux.HandleFunc("DELETE "+deployments+"/{name}", func(w http.ResponseWriter, r *http.Request) {
		cluster.Delete(r.PathValue("name"))
		answer(w, http.StatusOK, object{"kind": "Status", "apiVersion": "v1", "status": "Success"})
	})
	mux.HandleFunc("GET "+pods, func(w http.ResponseWriter, r *http.Request) {
		items := []object{}
		for _, name := range cluster.Names() {
			if label := r.FormValue("labelSelector"); label != "" && label != "app="+name {
				continue
			}
			for _, pod := range cluster.Pods(name) {
				items = append(items, fromPod(pod, r.PathValue("namespace")))
			}
		}
		answer(w, http.StatusOK, object{"kind": "PodList", "apiVersion": "v1", "items": items})
	})
	mux.HandleFunc("DELETE "+pods+"/{name}", func(w http.ResponseWriter, r *http.Request) {
		if !cluster.Stop(r.PathValue("name")) {
			fail(w, http.StatusNotFound, "NotFound", "no pod "+r.PathValue("name"))
			return
		}
		answer(w, http.StatusOK, object{"kind": "Status", "apiVersion": "v1", "status": "Success"})
	})
	return mux
}

// save writes down what is wanted. The pods come later: that is the robot's work.
func save(cluster *o.Cluster, w http.ResponseWriter, r *http.Request, code int) {
	var body deployment
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		fail(w, http.StatusBadRequest, "BadRequest", err.Error())
		return
	}
	d, err := toDeployment(body)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, "Invalid", err.Error())
		return
	}
	if r.Method == http.MethodPost && cluster.Wanted(d.Name).Image != "" {
		fail(w, http.StatusConflict, "AlreadyExists", d.Name+" exists already")
		return
	}
	if err := cluster.Apply(d); err != nil {
		fail(w, http.StatusUnprocessableEntity, "Invalid", err.Error())
		return
	}
	answer(w, code, fromDeployment(d, cluster.Pods(d.Name), r.PathValue("namespace")))
}

// ── The shapes of the Kubernetes API, as far as this lab needs them ──────────

type object = map[string]any

type deployment struct {
	Metadata struct{ Name string }
	Spec     struct {
		Replicas *int
		Strategy struct {
			RollingUpdate struct{ MaxSurge, MaxUnavailable *int }
		}
		Template struct {
			Spec struct {
				Containers []struct{ Image string }
			}
		}
	}
}

func toDeployment(body deployment) (o.Deployment, error) {
	if len(body.Spec.Template.Spec.Containers) != 1 {
		return o.Deployment{}, errors.New("a pod has exactly one container in this lab")
	}
	or := func(n *int, standard int) int {
		if n == nil {
			return standard
		}
		return *n
	}
	return o.Deployment{
		Name:           body.Metadata.Name,
		Image:          body.Spec.Template.Spec.Containers[0].Image,
		Replicas:       or(body.Spec.Replicas, 1),
		MaxSurge:       or(body.Spec.Strategy.RollingUpdate.MaxSurge, 1),
		MaxUnavailable: or(body.Spec.Strategy.RollingUpdate.MaxUnavailable, 0),
		Request:        o.Resources{CPU: 500, MemoryMB: 256}, // this lab gives every pod the same
	}, nil
}

func fromDeployment(d o.Deployment, pods []o.Pod, namespace string) object {
	ready, updated := 0, 0
	for _, pod := range pods {
		if pod.Status == o.Ready {
			ready++
		}
		if pod.Image == d.Image {
			updated++
		}
	}
	labels := object{"app": d.Name}
	return object{
		"kind": "Deployment", "apiVersion": "apps/v1",
		"metadata": object{"name": d.Name, "namespace": namespace, "labels": labels},
		"spec": object{
			"replicas": d.Replicas,
			"selector": object{"matchLabels": labels},
			"strategy": object{"type": "RollingUpdate", "rollingUpdate": object{
				"maxSurge": d.MaxSurge, "maxUnavailable": d.MaxUnavailable,
			}},
			"template": object{
				"metadata": object{"labels": labels},
				"spec":     object{"containers": []object{{"name": d.Name, "image": d.Image}}},
			},
		},
		"status": object{"replicas": len(pods), "readyReplicas": ready, "updatedReplicas": updated},
	}
}

func fromPod(pod o.Pod, namespace string) object {
	phase, ready := "Running", "False"
	switch pod.Status {
	case o.Pending:
		phase = "Pending"
	case o.Failed:
		phase = "Failed"
	case o.Ready:
		ready = "True"
	}
	return object{
		"kind": "Pod", "apiVersion": "v1",
		"metadata": object{"name": pod.Name, "namespace": namespace, "labels": object{"app": pod.Deployment}},
		"spec":     object{"nodeName": pod.Node, "containers": []object{{"name": pod.Deployment, "image": pod.Image}}},
		"status":   object{"phase": phase, "conditions": []object{{"type": "Ready", "status": ready}}},
	}
}

func answer(w http.ResponseWriter, code int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print(err)
	}
}

func fail(w http.ResponseWriter, code int, reason, message string) {
	answer(w, code, object{
		"kind": "Status", "apiVersion": "v1", "status": "Failure",
		"code": code, "reason": reason, "message": strings.TrimSpace(fmt.Sprint(message)),
	})
}
