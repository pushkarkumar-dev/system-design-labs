package runtime

// v3 gives the container files of its own. An overlay lies on top of the layers
// of the image like a sheet of glass. The command sees all of them as one disk,
// and what it changes is written on the glass. So the image never changes, and a
// hundred containers can share it.
//
// Then this disk becomes the root, and the disk of the host becomes the folder
// /old. When that is taken away, there is no path to the host any more. Only the
// empty folder is left.
func (c *Container) changeTheDisk(k *Steps) {
	root := c.Dir + "/root"
	k.MountOverlay(c.Layers, c.Dir+"/changes", c.Dir+"/work", root)

	k.Mkdir(root + "/old")
	k.PivotRoot(root, root+"/old")
	k.Chdir("/")
	k.Unmount("/old")

	k.MountProc("/proc") // the new disk has only an empty folder there
}
