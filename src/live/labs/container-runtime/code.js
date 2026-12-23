/* Which lines of the lab the page shows. The lines themselves are read from the Go files when the site is built
   (src/lib/live/code.mjs), so they are always the lab's. `after` says where to start, each entry of `lines` is a piece
   of one line, in order. A line that is missing stops the build. */
export const CODE = {
  init: { file: 'pkg/runtime/container.go', after: 'func (c *Container) Init(', lines: ['k := &Steps{kernel: kernel}', 'if c.Version >= 1 {', 'c.hideTheHost(k)', '}', 'if c.Version >= 3 {', 'c.changeTheDisk(k)', '}', 'k.Exec(c.Command)', 'return k.Err()'] },
  hide: { file: 'pkg/runtime/v1.go', after: 'func (c *Container) hideTheHost(', lines: ['k.MakePrivate("/")', 'k.SetHostname(c.ID)', '// ps reads /proc', 'k.MountProc("/proc")'] },
  limit: { file: 'pkg/runtime/v2.go', after: 'func (c *Container) limit(', lines: ['mine := ours + "/" + c.ID', 'k.Mkdir(ours)', 'k.Write(all+"/cgroup.subtree_control", switchOn)', 'k.Write(ours+"/cgroup.subtree_control", switchOn)', 'k.Mkdir(mine)', 'k.Write(mine+"/memory.max", c.Limits.memory())', 'k.Write(mine+"/pids.max", c.Limits.pids())', 'k.Write(mine+"/cpu.max", c.Limits.cpu())', 'return mine'] },
  disk: { file: 'pkg/runtime/v3.go', after: 'func (c *Container) changeTheDisk(', lines: ['root := c.Dir + "/root"', 'k.MountOverlay(c.Layers, c.Dir+"/changes"', 'k.Mkdir(root + "/old")', 'k.PivotRoot(root, root+"/old")', 'k.Chdir("/")', 'k.Unmount("/old")', 'k.MountProc("/proc")'] },
};
/* what stands above each piece in the panel, and the pieces of each version */
export const PIECES = [
  [['init', 'Inside the new process']],
  [['hide', 'What it can see'], ['init', 'Inside the new process']],
  [['limit', 'How much it may use'], ['hide', 'What it can see']],
  [['disk', 'Which files it has'], ['limit', 'How much it may use'], ['hide', 'What it can see']],
];
