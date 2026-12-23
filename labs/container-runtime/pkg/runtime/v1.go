package runtime

// v1 changes what the command sees. The kernel has started it in new namespaces:
// it has its own list of processes, its own hostname and its own list of mounts.
//
// That list of mounts is a copy, but on most systems a copy that is still
// connected. A mount in here would show up on the host too. So we cut the
// connection before we do anything else.
func (c *Container) hideTheHost(k *Steps) {
	k.MakePrivate("/")
	k.SetHostname(c.ID)

	// ps reads /proc, and the old one still shows the processes of the host.
	k.MountProc("/proc")
}
