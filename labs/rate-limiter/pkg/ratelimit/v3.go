package ratelimit

import (
	"context"
	_ "embed"
	"time"

	"github.com/redis/go-redis/v9"
)

//go:embed v3.lua
var countInRedis string

var script = redis.NewScript(countInRedis)

// SharedWindow is v3: the counters of v2, but in Redis, where all servers find
// the same ones. They also survive the restart of a server.
//
// The price: every request makes a trip to Redis, and somebody has to decide
// what happens when Redis does not answer.
type SharedWindow struct {
	limit    int
	patience time.Duration
	failOpen bool
	redis    *redis.Client
}

// NewSharedWindow counts in the Redis at addr. A request waits for it no longer
// than its patience: without that, one Redis that hangs makes every request
// hang for seconds. Then failOpen decides. True lets everybody in without a
// count, false lets nobody in.
func NewSharedWindow(addr string, limit int, patience time.Duration, failOpen bool) *SharedWindow {
	client := redis.NewClient(&redis.Options{
		Addr:                  addr,
		DialTimeout:           patience,
		ContextTimeoutEnabled: true,
		MaxRetries:            -1, // no second try: the first one may have counted
	})
	return &SharedWindow{limit: limit, patience: patience, failOpen: failOpen, redis: client}
}

// Allow does not look at the time it is given. Four servers have four clocks,
// and the script asks the only one that all of them share: the one of Redis.
func (s *SharedWindow) Allow(key string, _ time.Time) Answer {
	ctx, cancel := context.WithTimeout(context.Background(), s.patience)
	defer cancel()

	window := []string{"window:" + key}
	reply, err := script.Run(ctx, s.redis, window, s.limit).Int64Slice()
	if err != nil {
		return Answer{Allowed: s.failOpen, Err: err}
	}
	if reply[0] == 0 {
		return no(time.Duration(reply[1]) * time.Millisecond)
	}
	return yes(int(reply[1]))
}

func (s *SharedWindow) Close() error {
	return s.redis.Close()
}
