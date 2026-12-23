package runtime

import (
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"slices"
	"strconv"
	"strings"
)

// toy is a small Linux for the tests. It knows only the rules that this lab
// needs, but there it is as strict as the real one: what is forgotten here goes
// wrong here too. The rules are those of the man pages mount_namespaces(7),
// pivot_root(2), chroot(2) and pid_namespaces(7), and of the kernel's own text
// about cgroup v2.
type toy struct {
	disk     map[string]string // the files of the host: path → text
	groups   map[string]*group
	running  []*process
	host     *process // the shell in which we type
	next     int      // the next process number of the host
	programs map[string]func(p *process) error
	forget   string // the name of one call that does nothing, but says "done"
}

var (
	errNoFile  = errors.New("no such file or directory")
	errInvalid = errors.New("invalid argument")                 // EINVAL
	errBusy    = errors.New("device or resource busy")          // EBUSY
	errAgain   = errors.New("resource temporarily unavailable") // EAGAIN
	errKilled  = errors.New("killed: out of memory")
)

// keep is a file that nobody sees. It stands for a folder that may be empty.
const keep = ".keep"

func newToy() *toy {
	t := &toy{disk: map[string]string{}, groups: map[string]*group{}, next: 4310, programs: map[string]func(*process) error{}}
	for file, text := range map[string]string{
		"/bin/sh": "a shell", "/bin/ps": "a program", "/etc/passwd": "the users of the host", "/home/me/letter": "dear Ada",
		"/lab/images/alpine/layer0/bin/sh": "a shell", "/lab/images/alpine/layer0/etc/passwd": "root",
		"/lab/images/alpine/layer0/etc/motd": "welcome", "/lab/images/alpine/layer1/etc/motd": "welcome to layer 1",
		"/lab/images/alpine/layer0/proc/" + keep: "",
	} {
		t.disk[file] = text
	}
	all := &pidSpace{}
	mounts := &mountSpace{}
	shared := &peers{} // systemd makes all mounts shared
	mounts.add(&mount{at: "/", fs: folder{t.disk, ""}, peers: shared})
	mounts.add(&mount{at: "/proc", fs: procfs{t, all}, peers: shared})
	name := "my-computer"
	root := newGroup(nil)
	t.groups["/sys/fs/cgroup"] = root
	t.host = &process{toy: t, name: "sh", hostname: &name, pids: all, mounts: mounts, group: root, root: "/", cwd: "/"}
	t.join(t.host)
	return t
}

// ── Processes ────────────────────────────────────────────────────────────────

// process is one process, and what it sees. It is also the Kernel of this lab:
// a request does something to the process that asks.
type process struct {
	toy       *toy
	name      string
	numbers   map[*pidSpace]int
	pids      *pidSpace
	hostname  *string
	mounts    *mountSpace
	group     *group
	root, cwd string // places in mounts
	memoryMB  int
}

// pidSpace is a list of process numbers. Whoever is in it has a number in all
// spaces above too.
type pidSpace struct {
	above *pidSpace
	last  int
}

func (t *toy) join(p *process) {
	p.numbers = map[*pidSpace]int{}
	for space := p.pids; space != nil; space = space.above {
		if space.above == nil {
			t.next++
			p.numbers[space] = t.next
		} else {
			space.last++
			p.numbers[space] = space.last
		}
	}
	t.running = append(t.running, p)
}

func (t *toy) end(gone func(*process) bool) {
	t.running = slices.DeleteFunc(t.running, gone)
}

// Start is clone and exec in one: a new process that runs Init.
func (p *process) Start(c *Container, group string) error {
	child := *p
	child.name = "init"
	if c.Version >= 1 {
		name := *p.hostname
		child.hostname = &name
		child.pids = &pidSpace{above: p.pids}
		child.mounts = p.mounts.copy()
	}
	if group != "" {
		if child.group = p.toy.groups[group]; child.group == nil {
			return fmt.Errorf("cgroup %s: %w", group, errNoFile)
		}
	}
	text, err := json.Marshal(c) // the real one goes through a command line
	if err != nil {
		return err
	}
	var inside Container
	if err := json.Unmarshal(text, &inside); err != nil {
		return err
	}
	p.toy.join(&child)
	err = inside.Init(&child)
	if child.pids != p.pids { // when number 1 ends, everybody in its space ends
		p.toy.end(func(q *process) bool { return q.pids == child.pids })
		child.mounts.disconnect()
	} else {
		p.toy.end(func(q *process) bool { return q == &child })
	}
	return err
}

func (p *process) Exec(command []string) error {
	if _, err := p.read("/bin/" + command[0]); err != nil {
		return fmt.Errorf("exec %s: %w", command[0], err)
	}
	p.name = command[0]
	return p.toy.programs[command[0]](p)
}

func (p *process) SetHostname(name string) error {
	if p.toy.forget != "SetHostname" {
		*p.hostname = name
	}
	return nil
}

// ── What a program can do ────────────────────────────────────────────────────

// ps reads /proc, like the real one.
func (p *process) ps() []string {
	files, inside := p.mounts.find(p.path("/proc"))
	if inside != "/" {
		return nil
	}
	return files.list()
}

func (p *process) fork(name string) (*process, error) {
	for g := p.group; g != nil; g = g.above {
		if limit, err := strconv.Atoi(g.files["pids.max"]); err == nil && p.toy.count(g) >= limit {
			return nil, fmt.Errorf("fork: %w", errAgain)
		}
	}
	child := *p
	child.name, child.memoryMB = name, 0
	p.toy.join(&child)
	return &child, nil
}

func (t *toy) count(g *group) int {
	n := 0
	for _, p := range t.running {
		if p.group.below(g) {
			n++
		}
	}
	return n
}

// use takes memory. Over the limit, the kernel kills a process of this group.
func (p *process) use(mb int) error {
	p.memoryMB += mb
	for g := p.group; g != nil; g = g.above {
		limit, err := strconv.Atoi(g.files["memory.max"])
		used := 0
		for _, q := range p.toy.running {
			if q.group.below(g) {
				used += q.memoryMB
			}
		}
		if err == nil && used*1024*1024 > limit {
			p.toy.end(func(q *process) bool { return q == p })
			return errKilled
		}
	}
	return nil
}

func (p *process) read(file string) (string, error) {
	fs, inside := p.mounts.find(p.path(file))
	return fs.read(inside)
}

func (p *process) write(file, text string) error {
	fs, inside := p.mounts.find(p.path(file))
	return fs.write(inside, text)
}

func (p *process) remove(file string) error {
	fs, inside := p.mounts.find(p.path(file))
	return fs.remove(inside)
}

// ls lists the names in a folder.
func (p *process) ls(dir string) []string {
	at := p.path(dir)
	fs, inside := p.mounts.find(at)
	var names []string
	add := func(file, dir string) {
		if rest, ok := strings.CutPrefix(file, strings.TrimSuffix(dir, "/")+"/"); ok && rest != "" {
			name, _, _ := strings.Cut(rest, "/")
			names = append(names, name)
		}
	}
	for _, file := range fs.list() {
		add(file, inside)
	}
	slices.Sort(names)
	return slices.DeleteFunc(slices.Compact(names), func(name string) bool { return name == keep })
}

// deleteEverything is "rm -r" for all that this process can see.
func (p *process) deleteEverything() {
	for _, m := range slices.Clone(p.mounts.mounts) {
		for _, file := range m.fs.list() {
			if place := path.Join(m.at, file); p.mounts.at(place) == m {
				_ = m.fs.remove(file)
			}
		}
	}
}

// path turns a name into a place in the mounts of this process. ".." stops at
// the root of the process, but only for somebody who is inside of it.
func (p *process) path(name string) string {
	at := p.cwd
	if strings.HasPrefix(name, "/") {
		at = p.root
	}
	for step := range strings.SplitSeq(name, "/") {
		switch {
		case step == "" || step == ".":
		case step == "..":
			if at != p.root {
				at = path.Dir(at)
			}
		default:
			at = path.Join(at, step)
		}
	}
	return at
}

func (p *process) Chdir(dir string) error {
	p.cwd = p.path(dir)
	return nil
}

// chroot changes where "/" is. Where the process stands does not change.
func (p *process) chroot(dir string) { p.root = p.path(dir) }

// ── Files and mounts ─────────────────────────────────────────────────────────

type filesystem interface {
	read(file string) (string, error)
	write(file, text string) error
	remove(file string) error
	list() []string
}

// folder is a part of the disk of the host.
type folder struct {
	disk map[string]string
	at   string // "" for the whole disk
}

func (f folder) read(file string) (string, error) {
	if text, ok := f.disk[f.at+file]; ok {
		return text, nil
	}
	return "", errNoFile
}

func (f folder) write(file, text string) error { f.disk[f.at+file] = text; return nil }

func (f folder) remove(file string) error {
	if _, err := f.read(file); err != nil {
		return err
	}
	delete(f.disk, f.at+file)
	return nil
}

func (f folder) list() []string {
	var files []string
	for file := range f.disk {
		if inside, ok := strings.CutPrefix(file, f.at+"/"); ok {
			files = append(files, "/"+inside)
		}
	}
	slices.Sort(files)
	return files
}

// overlay shows several folders as one. The highest one with a file wins.
type overlay struct {
	changes folder
	layers  []folder // the highest first
}

const deleted = "(deleted)" // stands in changes for a file that is gone

func (o overlay) read(file string) (string, error) {
	for _, layer := range append([]folder{o.changes}, o.layers...) {
		if text, err := layer.read(file); err == nil {
			if text == deleted {
				break
			}
			return text, nil
		}
	}
	return "", errNoFile
}

func (o overlay) write(file, text string) error { return o.changes.write(file, text) }

func (o overlay) remove(file string) error {
	if _, err := o.read(file); err != nil {
		return err
	}
	o.changes.remove(file)
	for _, layer := range o.layers {
		if _, err := layer.read(file); err == nil {
			return o.changes.write(file, deleted)
		}
	}
	return nil
}

func (o overlay) list() []string {
	files := o.changes.list()
	for _, layer := range o.layers {
		files = append(files, layer.list()...)
	}
	slices.Sort(files)
	return slices.DeleteFunc(slices.Compact(files), func(file string) bool {
		_, err := o.read(file)
		return err != nil
	})
}

// procfs shows the processes of one space, with their numbers in this space.
type procfs struct {
	toy  *toy
	pids *pidSpace
}

func (f procfs) list() []string {
	var lines []string
	for _, p := range f.toy.running {
		if number, visible := p.numbers[f.pids]; visible {
			lines = append(lines, fmt.Sprintf("%d %s", number, p.name))
		}
	}
	return lines
}
func (f procfs) read(string) (string, error) { return "", errNoFile }
func (f procfs) write(string, string) error  { return errInvalid }
func (f procfs) remove(string) error         { return errInvalid }

// mount puts a filesystem at a place.
type mount struct {
	at    string
	fs    filesystem
	peers *peers // nil when it is private
}

// peers are all copies of one shared mount, in all mount spaces. What is mounted
// below one of them appears below all of them.
type peers struct{ in []*mountSpace }

type mountSpace struct{ mounts []*mount }

func (s *mountSpace) add(m *mount) {
	s.mounts = append(s.mounts, m)
	if m.peers != nil && !slices.Contains(m.peers.in, s) {
		m.peers.in = append(m.peers.in, s)
	}
}

func (s *mountSpace) copy() *mountSpace {
	c := &mountSpace{}
	for _, m := range s.mounts {
		c.add(&mount{at: m.at, fs: m.fs, peers: m.peers})
	}
	return c
}

// disconnect makes every mount private.
func (s *mountSpace) disconnect() {
	for _, m := range s.mounts {
		if m.peers != nil {
			m.peers.in = slices.DeleteFunc(m.peers.in, func(other *mountSpace) bool { return other == s })
			m.peers = nil
		}
	}
}

func below(file, dir string) bool {
	return file == dir || dir == "/" || strings.HasPrefix(file, dir+"/")
}

// at finds the mount in which a place lies. The last one wins.
func (s *mountSpace) at(place string) *mount {
	var found *mount
	for _, m := range s.mounts {
		if below(place, m.at) && (found == nil || len(m.at) >= len(found.at)) {
			found = m
		}
	}
	return found
}

func (s *mountSpace) find(place string) (filesystem, string) {
	m := s.at(place)
	return m.fs, "/" + strings.TrimPrefix(strings.TrimPrefix(place, m.at), "/")
}

func (p *process) mount(dir string, fs filesystem) error {
	at := p.path(dir)
	parent := p.mounts.at(at)
	if parent.peers == nil {
		p.mounts.add(&mount{at: at, fs: fs})
		return nil
	}
	all := &peers{}
	for _, space := range slices.Clone(parent.peers.in) {
		space.add(&mount{at: at, fs: fs, peers: all})
	}
	return nil
}

func (p *process) MakePrivate(dir string) error {
	if p.toy.forget != "MakePrivate" {
		p.mounts.disconnect()
	}
	return nil
}

func (p *process) MountProc(dir string) error {
	if p.toy.forget == "MountProc" {
		return nil
	}
	return p.mount(dir, procfs{p.toy, p.pids})
}

func (p *process) MountOverlay(layers []string, changes, work, dir string) error {
	for _, dir := range []string{work, dir} {
		p.toy.disk[p.path(dir)+"/"+keep] = "" // the real one makes these folders too
	}
	o := overlay{changes: folder{p.toy.disk, p.path(changes)}}
	for _, layer := range slices.Backward(layers) {
		o.layers = append(o.layers, folder{p.toy.disk, p.path(layer)})
	}
	return p.mount(dir, o)
}

func (p *process) PivotRoot(root, old string) error {
	newRoot, putOld := p.path(root), p.path(old)
	m := p.mounts.at(newRoot)
	switch {
	case newRoot == "/":
		return fmt.Errorf("pivot_root: %w", errBusy)
	case m.at != newRoot, !below(putOld, newRoot), p.root != "/":
		return fmt.Errorf("pivot_root: %w", errInvalid)
	case m.peers != nil, p.mounts.at(path.Dir(newRoot)).peers != nil:
		return fmt.Errorf("pivot_root: the mounts are shared: %w", errInvalid)
	}
	putOld = strings.TrimPrefix(putOld, newRoot)
	for _, m := range p.mounts.mounts {
		if below(m.at, newRoot) {
			m.at = path.Join("/", strings.TrimPrefix(m.at, newRoot))
		} else {
			m.at = path.Join(putOld, m.at)
		}
	}
	return nil
}

func (p *process) Unmount(dir string) error {
	if p.toy.forget == "Unmount" {
		return nil
	}
	at := p.path(dir)
	before := len(p.mounts.mounts)
	p.mounts.mounts = slices.DeleteFunc(p.mounts.mounts, func(m *mount) bool { return m.at != "/" && below(m.at, at) })
	if len(p.mounts.mounts) == before {
		return fmt.Errorf("umount %s: %w", dir, errInvalid)
	}
	return nil
}

func (p *process) Mkdir(dir string) error {
	if strings.HasPrefix(dir, "/sys/fs/cgroup") {
		return p.toy.mkdirGroup(dir)
	}
	return p.write(dir+"/"+keep, "")
}

func (p *process) Rmdir(dir string) error {
	if g := p.toy.groups[dir]; g != nil {
		if p.toy.count(g) > 0 {
			return errBusy
		}
		delete(p.toy.groups, dir)
		return nil
	}
	return fmt.Errorf("rmdir %s: %w", dir, errNoFile) // this lab uses it only for cgroups
}

func (p *process) RemoveAll(dir string) error {
	for _, file := range (folder{p.toy.disk, p.path(dir)}).list() {
		delete(p.toy.disk, p.path(dir)+file)
	}
	return nil
}

// ── Cgroups ──────────────────────────────────────────────────────────────────

type group struct {
	above *group
	files map[string]string
}

var controllers = map[string]map[string]string{
	"memory": {"memory.max": "max"},
	"pids":   {"pids.max": "max"},
	"cpu":    {"cpu.max": "max 100000"},
}

// newGroup has only those files that the group above has switched on.
func newGroup(above *group) *group {
	g := &group{above: above, files: map[string]string{"cgroup.subtree_control": ""}}
	if above != nil {
		for _, name := range strings.Fields(above.files["cgroup.subtree_control"]) {
			for file, text := range controllers[name] {
				g.files[file] = text
			}
		}
	}
	return g
}

func (g *group) below(other *group) bool {
	return g == other || g.above != nil && g.above.below(other)
}

func (t *toy) mkdirGroup(dir string) error {
	above := t.groups[path.Dir(dir)]
	if above == nil {
		return fmt.Errorf("mkdir %s: %w", dir, errNoFile)
	}
	if t.groups[dir] == nil {
		t.groups[dir] = newGroup(above)
	}
	return nil
}

func (p *process) Write(file, text string) error {
	g := p.toy.groups[path.Dir(file)]
	if g == nil {
		return p.write(file, text)
	}
	name := path.Base(file)
	if _, exists := g.files[name]; !exists {
		return fmt.Errorf("%s: %w", file, errNoFile)
	}
	if name != "cgroup.subtree_control" {
		g.files[name] = text
		return nil
	}
	if p.toy.forget == "subtree_control" {
		return nil
	}
	if g.above != nil && slices.ContainsFunc(p.toy.running, func(q *process) bool { return q.group == g }) {
		return errBusy // a group has processes or children with limits, not both
	}
	for _, word := range strings.Fields(text) {
		name := strings.TrimPrefix(word, "+")
		if g.above != nil && !strings.Contains(g.above.files["cgroup.subtree_control"], name) {
			return fmt.Errorf("%s: %s is not switched on above: %w", file, name, errNoFile)
		}
		if !strings.Contains(g.files["cgroup.subtree_control"], name) {
			g.files["cgroup.subtree_control"] += " " + name
		}
	}
	for _, child := range p.toy.groups {
		if child.above == g {
			for file, text := range newGroup(g).files {
				if _, exists := child.files[file]; !exists {
					child.files[file] = text
				}
			}
		}
	}
	return nil
}
