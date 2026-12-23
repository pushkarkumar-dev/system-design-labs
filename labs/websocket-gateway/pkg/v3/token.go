package v3

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/pushkar1005/system-design-labs/labs/websocket-gateway/pkg/chat"
)

// TokenLife is short because a stolen token opens the door too.
const TokenLife = 5 * time.Minute

// Pass is what a token says: who comes back, and to which room.
type Pass struct {
	Room  string    `json:"room"`
	User  string    `json:"user"`
	Phone string    `json:"phone"` // ann may be here with two phones
	Until time.Time `json:"until"`
}

// token writes a pass and signs it. The gateway keeps no list of its tokens: it
// knows them by its own signature. Everybody can read a token, nobody can
// change it.
func (g *Gateway) token(pass Pass) []byte {
	pass.Until = time.Now().Add(TokenLife)
	b, _ := json.Marshal(pass)
	text := base64.RawURLEncoding.EncodeToString(b)
	return chat.Event{Event: "token", Token: text + "." + g.sign(text)}.Bytes()
}

func (g *Gateway) check(token string) (pass Pass, err error) {
	text, signature, _ := strings.Cut(token, ".")
	if !hmac.Equal([]byte(signature), []byte(g.sign(text))) {
		return pass, errors.New("this token is not from here")
	}
	b, _ := base64.RawURLEncoding.DecodeString(text) // we wrote it, so this works
	json.Unmarshal(b, &pass)
	if !time.Now().Before(pass.Until) {
		return pass, errors.New("this token is too old")
	}
	return pass, nil
}

func (g *Gateway) sign(text string) string {
	mac := hmac.New(sha256.New, g.secret)
	mac.Write([]byte(text))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
