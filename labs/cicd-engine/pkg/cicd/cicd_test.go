package cicd_test

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/cicd-engine/pkg/cicd"
)

// shop is the example without its breaks: they are there for people who watch.
func shop(t *testing.T) cicd.Pipeline {
	t.Helper()
	data, err := os.ReadFile("../../examples/shop.json")
	if err != nil {
		t.Fatal(err)
	}
	var p cicd.Pipeline
	if err := json.Unmarshal(data, &p); err != nil {
		t.Fatal(err)
	}
	for i := range p.Steps {
		p.Steps[i].Command = strings.TrimPrefix(p.Steps[i].Command, "sleep 0.2; ")
	}
	return p
}

// edit changes one file of one step, like a push.
func edit(p *cicd.Pipeline, step, file, old, new string) {
	for i := range p.Steps {
		if p.Steps[i].Name == step {
			files := map[string]string{}
			for name, content := range p.Steps[i].Files {
				files[name] = content
			}
			if !strings.Contains(files[file], old) {
				panic("nothing to edit in " + step)
			}
			files[file] = strings.Replace(files[file], old, new, 1)
			p.Steps[i].Files = files
		}
	}
}

func run(t *testing.T, engine cicd.Engine, p cicd.Pipeline) cicd.Report {
	t.Helper()
	report, err := engine.Run(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	return report
}

// one runs a pipeline of a single command.
func one(t *testing.T, step cicd.Step) cicd.Result {
	t.Helper()
	step.Name = "one"
	return run(t, cicd.NewSequential(cicd.Shell), cicd.Pipeline{Steps: []cicd.Step{step}}).Steps[0]
}

// ran lists the steps that really ran: not from the cache, and not skipped.
func ran(r cicd.Report) (names []string) {
	for _, step := range r.Steps {
		if !step.Cached && step.Status != cicd.Skipped {
			names = append(names, step.Step)
		}
	}
	return names
}

func status(r cicd.Report) (all string) {
	for _, step := range r.Steps {
		all += step.Step + " " + string(step.Status) + ", "
	}
	return strings.TrimSuffix(all, ", ")
}

func same(a []string, b ...string) bool { return fmt.Sprint(a) == fmt.Sprint(b) }

// fake is an Exec without a shell. Its output is made of the results it needs.
type fake struct {
	mu      sync.Mutex
	log     []string // "start x" and "end x"
	running int
	most    int
	fails   string
	wait    func(ctx context.Context, step string)
}

func (f *fake) exec(ctx context.Context, step cicd.Step, needs map[string]string) cicd.Result {
	f.mu.Lock()
	f.log = append(f.log, "start "+step.Name)
	f.running++
	f.most = max(f.most, f.running)
	f.mu.Unlock()
	if f.wait != nil {
		f.wait(ctx, step.Name)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.running--
	f.log = append(f.log, "end "+step.Name)
	if step.Name == f.fails {
		return cicd.Result{Step: step.Name, Status: cicd.Failed, Exit: 1}
	}
	if ctx.Err() != nil {
		return cicd.Result{Step: step.Name, Status: cicd.Cancelled, Exit: -1}
	}
	return cicd.Result{Step: step.Name, Status: cicd.Passed, Output: fmt.Sprint(step.Name, step.Command, step.Files, needs)}
}

func (f *fake) at(event string) int {
	for i, line := range f.log {
		if line == event {
			return i
		}
	}
	return -1
}

// ── the graph ───────────────────────────────────────────────────────────────

func TestOrderPutsNeedsFirst(t *testing.T) {
	order, err := cicd.TopoSort([]cicd.Step{
		{Name: "deploy", Needs: []string{"build", "test"}},
		{Name: "test", Needs: []string{"build"}},
		{Name: "build"},
	})
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, step := range order {
		names = append(names, step.Name)
	}
	if !same(names, "build", "test", "deploy") {
		t.Errorf("order %v", names)
	}
}

func TestABadGraphIsRefused(t *testing.T) {
	for want, steps := range map[string][]cicd.Step{
		"cycle":          {{Name: "a", Needs: []string{"c"}}, {Name: "b", Needs: []string{"a"}}, {Name: "c", Needs: []string{"b"}}},
		"does not exist": {{Name: "a", Needs: []string{"nobody"}}},
		"two steps":      {{Name: "a"}, {Name: "a"}},
		"no name":        {{Command: "true"}},
	} {
		for _, engine := range []cicd.Engine{
			cicd.NewSequential(cicd.Shell), cicd.NewParallel(cicd.Shell, 3), cicd.NewCached(cicd.Shell, 3),
		} {
			if _, err := engine.Run(context.Background(), cicd.Pipeline{Steps: steps}); err == nil || !strings.Contains(err.Error(), want) {
				t.Errorf("%T: want an error with %q, got %v", engine, want, err)
			}
		}
	}
}

// ── one step ────────────────────────────────────────────────────────────────

func TestAStepSeesItsFilesItsEnvAndWhatItNeeds(t *testing.T) {
	t.Setenv("SECRET", "of the runner")
	report := run(t, cicd.NewSequential(cicd.Shell), cicd.Pipeline{Steps: []cicd.Step{
		{Name: "flour", Command: "echo flour"},
		{Name: "bread", Needs: []string{"flour"}, Files: map[string]string{"in/water": "water\n"}, Env: map[string]string{"SALT": "salt"},
			Command: `cat needs/flour in/water; echo "$SALT [$SECRET]"; echo hot >&2; ls`},
	}})
	bread := report.Steps[1]
	if want := "flour\nwater\nsalt []\nin\nneeds\n"; bread.Output != want || bread.Log != "hot\n" || bread.Status != cicd.Passed {
		t.Errorf("%+v, want %q", bread, want)
	}
}

func TestAFailureKeepsTheExitCodeAndTheLog(t *testing.T) {
	got := one(t, cicd.Step{Command: "echo half; echo no >&2; exit 42"})
	if got.Status != cicd.Failed || got.Exit != 42 || got.Log != "no\n" || got.Output != "half\n" {
		t.Errorf("%+v", got)
	}
}

func TestAStepCannotWriteOutsideOfItsFolder(t *testing.T) {
	got := one(t, cicd.Step{Command: "true", Files: map[string]string{"../outside": "x"}})
	if got.Status != cicd.Failed || !strings.Contains(got.Log, "outside of the folder") {
		t.Errorf("%+v", got)
	}
}

// ends waits until the program whose number is in the file is gone. A program
// that was killed needs a moment for that.
func ends(t *testing.T, file string) bool {
	t.Helper()
	data, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	pid, _ := strconv.Atoi(strings.TrimSpace(string(data)))
	for i := 0; i < 1000; i++ {
		if syscall.Kill(pid, 0) != nil {
			return true
		}
		time.Sleep(10 * time.Millisecond)
	}
	return false
}

// Before the fix, only the shell was killed, and the step ended after 30 s.
func TestTheTimeLimitStopsWhatTheShellStarted(t *testing.T) {
	pid := filepath.Join(t.TempDir(), "pid")
	start := time.Now()
	got := one(t, cicd.Step{TimeoutMs: 200, Command: `sleep 30 & echo $! > "$PID"; wait; echo done`, Env: map[string]string{"PID": pid}})
	if took := time.Since(start); took > 10*time.Second {
		t.Errorf("it took %v", took)
	}
	if got.Status != cicd.Failed || got.Exit != -1 || got.Log != "stopped after 200 ms\n" {
		t.Errorf("%+v", got)
	}
	if !ends(t, pid) {
		t.Error("the sleep still runs")
	}
}

func TestAProgramInTheBackgroundEndsWithTheStep(t *testing.T) {
	pid := filepath.Join(t.TempDir(), "pid")
	quiet := one(t, cicd.Step{Command: `sleep 30 >/dev/null 2>&1 & echo $! > "$PID"; echo ok`, Env: map[string]string{"PID": pid}})
	if quiet.Status != cicd.Passed || quiet.Output != "ok\n" || !ends(t, pid) {
		t.Errorf("%+v", quiet)
	}
	loud := one(t, cicd.Step{Command: `sleep 30 & echo $! > "$PID"; echo ok`, Env: map[string]string{"PID": pid}})
	if loud.Status != cicd.Failed || !strings.Contains(loud.Log, "background") || !ends(t, pid) {
		t.Errorf("%+v", loud)
	}
}

// ── all versions ────────────────────────────────────────────────────────────

func versions(exec cicd.Exec) map[string]cicd.Engine {
	return map[string]cicd.Engine{
		"v0": cicd.NewSequential(exec), "v1": cicd.NewParallel(exec, 3), "v2": cicd.NewCached(exec, 3),
	}
}

func TestAllVersionsBuildTheSame(t *testing.T) {
	want := run(t, cicd.NewSequential(cicd.Shell), shop(t))
	for name, engine := range versions(cicd.Shell) {
		got := run(t, engine, shop(t))
		if got.Status != cicd.Passed {
			t.Fatalf("%s: %+v", name, got)
		}
		for i := range got.Steps {
			if got.Steps[i].Output != want.Steps[i].Output || got.Steps[i].Step != want.Steps[i].Step {
				t.Errorf("%s: step %d is %+v, want %+v", name, i, got.Steps[i], want.Steps[i])
			}
		}
	}
	web := want.Steps[9]
	if web.Step != "web" || !strings.Contains(web.Output, "bill()") || !strings.HasSuffix(web.Output, "<h1>Bread</h1>\n") {
		t.Errorf("the page has %q", web.Output)
	}
}

func TestAStepStartsAfterWhatItNeeds(t *testing.T) {
	for _, name := range []string{"v0", "v1", "v2"} {
		f := &fake{}
		run(t, versions(f.exec)[name], shop(t))
		for _, step := range shop(t).Steps {
			for _, need := range step.Needs {
				if f.at("end "+need) > f.at("start "+step.Name) {
					t.Errorf("%s: %s started before %s was done", name, step.Name, need)
				}
			}
		}
	}
}

func TestAFailureSkipsTheRest(t *testing.T) {
	for name, engine := range versions(cicd.Shell) {
		p := shop(t)
		edit(&p, "checkout", "checkout.sh", "- $(discount $1)", "")
		got := run(t, engine, p)
		want := "utils passed, styles passed, icons passed, prices passed, stock passed, users passed, cart passed, report passed, checkout failed, web skipped"
		if got.Status != cicd.Failed || status(got) != want {
			t.Errorf("%s: %s", name, status(got))
		}
		if log := got.Steps[8].Log; log != "got 1070, want 1016\n" {
			t.Errorf("%s: checkout says %q", name, log)
		}
	}
}

func TestNothingToDoPasses(t *testing.T) {
	for name, engine := range versions(cicd.Shell) {
		if got := run(t, engine, cicd.Pipeline{Name: "empty"}); got.Status != cicd.Passed || len(got.Steps) != 0 {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

func TestTheCallerCanStopARun(t *testing.T) {
	for name, engine := range versions(cicd.Shell) {
		ctx, stop := context.WithTimeout(context.Background(), 100*time.Millisecond)
		start := time.Now()
		report, err := engine.Run(ctx, cicd.Pipeline{Steps: []cicd.Step{
			{Name: "slow", Command: "sleep 30; echo done"}, {Name: "after", Needs: []string{"slow"}, Command: "echo after"},
		}})
		stop()
		if err != nil || status(report) != "slow cancelled, after skipped" || report.Status != cicd.Cancelled || time.Since(start) > 10*time.Second {
			t.Errorf("%s: %v, %s, %v", name, err, status(report), time.Since(start))
		}
	}
}

// ── v1 ──────────────────────────────────────────────────────────────────────

// Before the fix, the stages ran one after the other, also when nothing
// connected them.
func TestV1StepsThatNeedNothingRunTogether(t *testing.T) {
	var arrived sync.WaitGroup
	arrived.Add(3)
	all := make(chan struct{})
	go func() { arrived.Wait(); close(all) }()
	f := &fake{wait: func(_ context.Context, step string) {
		arrived.Done()
		select {
		case <-all: // the other two are here too
		case <-time.After(20 * time.Second):
			t.Errorf("%s waited alone", step)
		}
	}}
	run(t, cicd.NewParallel(f.exec, 3), cicd.Pipeline{Steps: []cicd.Step{{Name: "a"}, {Name: "b"}, {Name: "c"}}})
}

func TestV1HasNoMoreWorkersThanItSays(t *testing.T) {
	f := &fake{wait: func(context.Context, string) { time.Sleep(time.Millisecond) }}
	p := cicd.Pipeline{}
	for i := 0; i < 50; i++ {
		p.Steps = append(p.Steps, cicd.Step{Name: fmt.Sprint(i)})
	}
	if run(t, cicd.NewParallel(f.exec, 4), p); f.most > 4 {
		t.Errorf("%d steps at the same time", f.most)
	}
}

// Before the fix, a step that was stopped was called "failed", like the one
// that broke, and whoever looked for the error opened the wrong log.
func TestV1AFailureStopsTheOthersAndTheyAreCalledCancelled(t *testing.T) {
	start := time.Now()
	report := run(t, cicd.NewParallel(cicd.Shell, 3), cicd.Pipeline{Steps: []cicd.Step{
		{Name: "slow", Command: "sleep 30; echo done"},
		{Name: "bad", Command: "exit 1"},
		{Name: "after", Needs: []string{"slow"}, Command: "echo after"},
	}})
	if want := "slow cancelled, bad failed, after skipped"; status(report) != want || report.Status != cicd.Failed {
		t.Errorf("%s, want %s", status(report), want)
	}
	if took := time.Since(start); took > 10*time.Second {
		t.Errorf("it took %v", took)
	}
}

// ── v2 ──────────────────────────────────────────────────────────────────────

func TestV2OnlyRunsWhatCanHaveChanged(t *testing.T) {
	for name, c := range map[string]struct {
		push func(*cicd.Pipeline)
		want []string
	}{
		"nothing": {func(*cicd.Pipeline) {}, nil},
		"a page":  {func(p *cicd.Pipeline) { edit(p, "web", "index.html", "Bread", "Our bread") }, []string{"web"}},
		// seven others need utils, directly or not
		"a function in utils": {
			func(p *cicd.Pipeline) { edit(p, "utils", "utils.sh", "tax()", "free() { echo 0; }\ntax()") },
			[]string{"utils", "prices", "stock", "users", "cart", "report", "checkout", "web"},
		},
		// the comment does not get into the result of utils
		"a comment in utils": {func(p *cicd.Pipeline) { edit(p, "utils", "utils.sh", "in cents", "in cent") }, []string{"utils"}},
		// the bug of the first version of this lab
		"a command":  {func(p *cicd.Pipeline) { p.Steps[2].Command += "; echo '<!-- icons -->'" }, []string{"icons", "web"}},
		"a variable": {func(p *cicd.Pipeline) { p.Steps[1].Env = map[string]string{"THEME": "dark"} }, []string{"styles"}},
	} {
		engine := cicd.NewCached(cicd.Shell, 3)
		first := run(t, engine, shop(t))
		p := shop(t)
		c.push(&p)
		second := run(t, engine, p)
		if got := ran(second); !same(got, c.want...) || second.Status != cicd.Passed {
			t.Errorf("%s: %v ran, want %v", name, got, c.want)
		}
		if name == "nothing" {
			for i := range first.Steps {
				if !second.Steps[i].Cached || second.Steps[i].Output != first.Steps[i].Output {
					t.Errorf("step %d came back as %+v", i, second.Steps[i])
				}
			}
		}
	}
}

// Rounding up looks right in utils: its own test uses 1000. Fay's bill in
// checkout is a cent too high. Checkout has not changed, and it must run.
func TestV2AMistakeInUtilsIsFoundInCheckout(t *testing.T) {
	engine := cicd.NewCached(cicd.Shell, 3)
	run(t, engine, shop(t))
	p := shop(t)
	edit(&p, "utils", "utils.sh", "$1 * 107 / 100", "($1 * 107 + 99) / 100")
	got := run(t, engine, p)
	want := "utils passed, styles passed, icons passed, prices passed, stock passed, users passed, cart passed, report passed, checkout failed, web skipped"
	if status(got) != want || got.Steps[8].Log != "got 1017, want 1016\n" {
		t.Errorf("%s\n%s", status(got), got.Steps[8].Log)
	}
}

// Before the fix, only the name of the old result came back, and the next step
// had nothing to work with.
func TestV2AStepWorksWithAResultFromTheCache(t *testing.T) {
	engine := cicd.NewCached(cicd.Shell, 3)
	build := cicd.Step{Name: "build", Command: "echo built"}
	run(t, engine, cicd.Pipeline{Steps: []cicd.Step{build}})
	got := run(t, engine, cicd.Pipeline{Steps: []cicd.Step{build, {Name: "ship", Needs: []string{"build"}, Command: "cat needs/build"}}})
	if !got.Steps[0].Cached || got.Steps[1].Output != "built\n" {
		t.Errorf("%+v", got)
	}
}

func TestV2AFailureIsNotRemembered(t *testing.T) {
	f := &fake{fails: "a"}
	engine := cicd.NewCached(f.exec, 1)
	p := cicd.Pipeline{Steps: []cicd.Step{{Name: "a"}}}
	run(t, engine, p)
	f.fails = ""
	if got := run(t, engine, p); got.Steps[0].Cached || got.Status != cicd.Passed {
		t.Errorf("%+v", got)
	}
}

// Everything that the command can see is in the key, and nothing can pretend
// to be something else.
func TestKey(t *testing.T) {
	step := cicd.Step{Name: "x", Command: "make", Env: map[string]string{"A": "1", "B": "2"}, Files: map[string]string{"f": "1"}}
	needs := map[string]string{"utils": "1"}
	keys := map[string]string{}
	for name, change := range map[string]func(){
		"nothing": func() {},
		"command": func() { step.Command = "make -k" },
		"env":     func() { step.Env = map[string]string{"A": "1", "B": "3"} },
		// the first version of this lab gave this the same key as "nothing"
		"env that looks like two": func() { step.Env = map[string]string{"A": "1\nenv:B=2"} },
		"no env":                  func() { step.Env = nil },
		"file":                    func() { step.Files = map[string]string{"f": "2"} },
		"name of a file":          func() { step.Files = map[string]string{"g": "1"} },
		"result":                  func() { needs = map[string]string{"utils": "2"} },
		"name of a result":        func() { needs = map[string]string{"tools": "1"} },
		"file instead of result": func() {
			step.Files = map[string]string{"f": "1", "needs/utils": "1"}
			needs = nil
		},
	} {
		oldStep, oldNeeds := step, needs
		change()
		key := cicd.Key(step, needs)
		if other, twice := keys[key]; twice {
			t.Errorf("%q and %q have the same key", name, other)
		}
		keys[key] = name
		step, needs = oldStep, oldNeeds
	}
	for i := 0; i < 100; i++ {
		if keys[cicd.Key(step, needs)] != "nothing" {
			t.Fatal("the same step got another key")
		}
	}
	step.Name, step.TimeoutMs = "y", 5
	if keys[cicd.Key(step, needs)] != "nothing" {
		t.Error("the command cannot see its name or its time limit, so they do not belong into the key")
	}
}

func TestV2ManyRunsAtOnce(t *testing.T) {
	engine := cicd.NewCached((&fake{}).exec, 3)
	want := run(t, engine, shop(t))
	var all sync.WaitGroup
	for i := 0; i < 20; i++ {
		all.Add(1)
		go func() {
			defer all.Done()
			got, err := engine.Run(context.Background(), shop(t))
			for i := range got.Steps {
				got.Steps[i].Cached = false
			}
			if err != nil || !reflect.DeepEqual(got, want) {
				t.Errorf("%v: %+v", err, got)
			}
		}()
	}
	all.Wait()
}
