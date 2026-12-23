package cicd

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

// Shell runs the command of a step in a new folder, and then removes the folder.
func Shell(ctx context.Context, step Step, needs map[string]string) (result Result) {
	start := time.Now()
	result = Result{Step: step.Name, Status: Failed, Exit: -1}
	defer func() { result.Ms = time.Since(start).Milliseconds() }()

	folder, err := prepare(step, needs)
	if err != nil {
		result.Log = err.Error()
		return result
	}
	defer os.RemoveAll(folder)

	limit := ctx
	if step.TimeoutMs > 0 {
		var stop context.CancelFunc
		limit, stop = context.WithTimeout(ctx, time.Duration(step.TimeoutMs)*time.Millisecond)
		defer stop()
	}
	var output, log bytes.Buffer
	cmd := exec.CommandContext(limit, "sh", "-c", step.Command)
	cmd.Dir = folder
	cmd.Stdout = &output
	cmd.Stderr = &log
	cmd.Env = []string{"PATH=" + os.Getenv("PATH")}
	for name, value := range step.Env {
		cmd.Env = append(cmd.Env, name+"="+value)
	}
	killTheWholeGroup(cmd)

	err = cmd.Run()
	if cmd.Process != nil {
		_ = cmd.Cancel() // what the command left running in the background
	}
	result.Output = output.String()
	result.Exit = cmd.ProcessState.ExitCode()
	switch {
	case err == nil:
		result.Status = Passed
	case ctx.Err() != nil && result.Exit == -1:
		result.Status = Cancelled
	case limit.Err() != nil:
		fmt.Fprintf(&log, "stopped after %d ms\n", step.TimeoutMs)
	case errors.Is(err, exec.ErrWaitDelay):
		fmt.Fprintln(&log, "a program in the background still holds the output")
	case result.Exit == -1:
		fmt.Fprintln(&log, err)
	}
	result.Log = log.String()
	return result
}

// killTheWholeGroup: when the time is over, Go kills the shell, and only the
// shell. The programs that the shell started go on, and we wait for them,
// because they hold the pipe of the output. So the step gets a process group of
// its own, and we kill the group.
func killTheWholeGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	cmd.WaitDelay = time.Second // and then we stop waiting for the output
}

// prepare makes the folder: the files of the step, and the results that it needs.
func prepare(step Step, needs map[string]string) (string, error) {
	files := map[string]string{}
	for name, content := range step.Files {
		files[name] = content
	}
	for name, output := range needs {
		files[filepath.Join("needs", name)] = output
	}
	for name := range files {
		if !filepath.IsLocal(name) {
			return "", fmt.Errorf("the file %q is outside of the folder", name)
		}
	}

	folder, err := os.MkdirTemp("", "step-")
	if err != nil {
		return "", err
	}
	for name, content := range files {
		path := filepath.Join(folder, name)
		err = errors.Join(err, os.MkdirAll(filepath.Dir(path), 0o755), os.WriteFile(path, []byte(content), 0o644))
	}
	if err != nil {
		os.RemoveAll(folder)
		return "", err
	}
	return folder, nil
}
