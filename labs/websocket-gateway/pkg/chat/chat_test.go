package chat_test

import (
	"testing"
	"testing/synctest"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/trouble"
	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/v1"
)

func TestTheGatewayIsFull(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		w := trouble.New(chat.Limit(2, &v1.Gateway{}), time.Hour)
		w.Settle = synctest.Wait
		defer w.Stop()

		ann, _ := w.Phone("ann")
		w.Phone("bob")
		for range 3 { // to say no three times must not change the count
			_, err := w.Phone("cat")
			if err == nil || err.Error() != "the gateway says 503 Service Unavailable" {
				t.Fatalf("the third phone got %v", err)
			}
		}
		if ann.Here() != "ann bob" {
			t.Errorf("the room is %s", ann.Here())
		}

		ann.Cut()
		synctest.Wait()
		if _, err := w.Phone("cat"); err != nil {
			t.Errorf("ann is gone, but cat got %v", err)
		}
	})
}

func TestAnEventIsShort(t *testing.T) {
	for want, got := range map[string][]byte{
		`{"event":"message","user":"ann","text":"tea?"}`:       chat.Message("ann", "tea?"),
		`{"event":"joined","user":"bob","here":["ann","bob"]}`: chat.Joined("bob", []string{"ann", "bob"}),
	} {
		if string(got) != want {
			t.Errorf("got %s, want %s", got, want)
		}
	}
}
