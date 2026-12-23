package pubsub

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
)

// Push is a worker that sends the messages of an inbox somewhere. The status
// of the answer says what to do next. It is the rule of SNS: after a 5xx or a
// 429 it is worth another try. A 404 will be a 404 the next time too.
//
// Two pushes on one inbox are two workers.
func Push(ctx context.Context, in *Inbox, post func(context.Context, Message) (status int)) {
	for {
		m, ok := in.Wait(ctx)
		if !ok {
			return
		}
		switch status := post(ctx, m); {
		case status >= 200 && status <= 299:
			in.Ack(m)
		case status >= 500, status == http.StatusTooManyRequests, status == noAnswer:
			in.Retry(m)
		default:
			in.GiveUp(m)
		}
	}
}

const noAnswer = 0

// Webhook posts a message to a web address as JSON. It has to be faster than
// the time that a worker has for its answer.
func Webhook(url string) func(context.Context, Message) int {
	client := &http.Client{
		Timeout: answerTime / 2,
		// Following a redirect can turn a POST into a GET, and the message
		// would be lost with a friendly 200.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return func(ctx context.Context, m Message) int {
		body, err := json.Marshal(m)
		if err != nil {
			return noAnswer
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
		if err != nil {
			return noAnswer
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err != nil {
			return noAnswer
		}
		res.Body.Close()
		return res.StatusCode
	}
}
