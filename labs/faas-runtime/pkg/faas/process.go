package faas

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strconv"
	"sync"
)

// Processes opens real rooms. Every room is a process: this same program, once
// more. So a room that hangs can be killed, and one that crashes takes nobody
// with it. RoomMain is what runs in there.
type Processes struct {
	Log io.Writer // for what the function prints when it crashes. nil: nowhere
}

func (b Processes) Photo(f Function) ([]byte, error) {
	cmd := exec.Command(os.Args[0], "room", f.Name, "photo")
	cmd.Stderr = b.Log
	return cmd.Output()
}

func (b Processes) Open(f Function, version int, photo []byte) (Room, error) {
	cmd := exec.Command(os.Args[0], "room", f.Name, strconv.Itoa(version))
	cmd.Stderr = b.Log
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	p := &process{to: json.NewEncoder(in), from: json.NewDecoder(out)}
	p.close = sync.OnceFunc(func() {
		cmd.Process.Kill()
		cmd.Wait()
	})
	_, err = in.Write(photo)
	if err == nil {
		err = p.from.Decode(new(string)) // the room says when it is ready
	}
	if err != nil {
		p.Close()
		return nil, fmt.Errorf("faas: no room for %s: %w", f.Name, err)
	}
	return p, nil
}

type process struct {
	to    *json.Encoder
	from  *json.Decoder
	close func()
}

func (p *process) Close() { p.close() }

// Do sends the input to the process and waits for the answer. When the time is
// over, the process is killed. Code that hangs does not listen to anything else.
func (p *process) Do(ctx context.Context, input string) (string, error) {
	stop := context.AfterFunc(ctx, p.close)
	defer stop()
	var output string
	err := p.to.Encode(input)
	if err == nil {
		err = p.from.Decode(&output)
	}
	switch {
	case err == nil:
		return output, nil
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		return "", ErrTimeout
	case ctx.Err() != nil:
		return "", ctx.Err()
	}
	return "", ErrCrashed
}

// RoomMain is the life of a room. A program that uses Processes calls it first
// in main. When this process is a room, RoomMain does not return.
func RoomMain(functions ...Function) {
	if len(os.Args) != 4 || os.Args[1] != "room" {
		return
	}
	for _, f := range functions {
		if f.Name == os.Args[2] {
			if err := live(f, os.Args[3], bufio.NewReader(os.Stdin), os.Stdout); err != nil {
				fmt.Fprintln(os.Stderr, "faas:", err)
				os.Exit(1)
			}
			os.Exit(0)
		}
	}
	fmt.Fprintln(os.Stderr, "faas: there is no function", os.Args[2])
	os.Exit(1)
}

func live(f Function, how string, in *bufio.Reader, out io.Writer) error {
	var state *State
	var err error
	switch how {
	case "photo":
		return takePhoto(f, out)
	case "2":
		state, err = fromPhoto(in)
	case "3":
		state, err = fromPhotoFresh(f, in)
	default:
		state = f.Init()
	}
	if err != nil {
		return err
	}
	from, to := json.NewDecoder(in), json.NewEncoder(out)
	if err := to.Encode("ready"); err != nil {
		return err
	}
	for {
		var input string
		if from.Decode(&input) != nil {
			return nil // the runtime has closed the door
		}
		if err := to.Encode(f.Handle(state, input)); err != nil {
			return err
		}
	}
}
