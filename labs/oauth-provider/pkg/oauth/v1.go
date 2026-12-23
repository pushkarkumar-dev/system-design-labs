package oauth

import "time"

// V1 lets only a code pass the browser. The app swaps the code for the token on its own line
// to the login server. A code works once, so an old address in the history is worth nothing.
//
// Its problem: an app on a phone can't prove that it is the app. The first one who comes with
// the code gets the token, and the thief can be faster.
type V1 struct{ *Server }

// grant is what the login server remembers about a code.
type grant struct {
	user  string
	ask   Ask
	end   time.Time
	token string // the ID of the token that this code buys
	used  bool
}

func (v V1) Authorize(user string, ask Ask) (string, error) {
	if err := v.check(ask); err != nil {
		return "", err
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	v.forgetOldCodes()
	code := random()
	v.codes[code] = &grant{
		user:  user,
		ask:   ask,
		end:   v.Now().Add(codeLife),
		token: random(),
	}
	return ask.back("?", "code", code), nil
}

// Exchange swaps a code for a token. A wrong try doesn't use the code up: otherwise everybody
// who sees the code could spoil Alice's login.
func (v V1) Exchange(swap Swap) (Tokens, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	g, err := v.find(swap)
	if err != nil {
		return Tokens{}, err
	}
	if g.used { // two have this code, and one of them is a thief
		v.cancelled[g.token] = true
		return Tokens{}, ErrCodeUsed
	}
	g.used = true
	return v.tokens(g), nil
}

func (v V1) find(swap Swap) (*grant, error) {
	g := v.codes[swap.Code]
	if g == nil || !v.Now().Before(g.end) {
		return nil, ErrCode
	}
	if swap.Client != g.ask.Client || swap.Redirect != g.ask.Redirect {
		return nil, ErrCode
	}
	if !same(swap.Secret, v.clients[swap.Client].Secret) {
		return nil, ErrSecret
	}
	return g, nil
}

func (v V1) tokens(g *grant) Tokens {
	t := Tokens{
		Access:  v.accessToken(g.token, g.user, g.ask),
		Type:    "Bearer",
		Expires: int(tokenLife.Seconds()),
		Scope:   g.ask.Scope,
	}
	if hasWord(g.ask.Scope, "openid") {
		t.ID = v.idToken(g.user, g.ask)
	}
	return t
}

// forgetOldCodes runs once a minute at most: a login shouldn't have to look at every code.
func (v V1) forgetOldCodes() {
	now := v.Now()
	if now.Sub(v.tidied) < time.Minute {
		return
	}
	v.tidied = now
	for code, g := range v.codes {
		if !now.Before(g.end) {
			delete(v.codes, code)
		}
	}
}
