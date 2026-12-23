package oauth

// V2 ties the code to the app that started the login (PKCE, RFC 7636). The app makes up a new
// secret for every login and sends only its hash through the browser. To swap the code, it has
// to show the secret itself. The thief has the code and the hash, and neither helps him.
//
// Its problem is on the other side: the photo API still lets in every token that our login
// server ever signed, also one that Alice's quiz app got for the quiz.
type V2 struct{ V1 }

func (v V2) Authorize(user string, ask Ask) (string, error) {
	// The method "plain" would send the secret itself through the browser.
	if ask.Challenge == "" || ask.Method != "S256" {
		return "", ErrChallenge
	}
	return v.V1.Authorize(user, ask)
}

func (v V2) Exchange(swap Swap) (Tokens, error) {
	challenge := v.challengeFor(swap.Code)
	if !same(hash(swap.Verifier), challenge) {
		return Tokens{}, ErrVerifier
	}
	return v.V1.Exchange(swap)
}

func (v V2) challengeFor(code string) string {
	v.mu.Lock()
	defer v.mu.Unlock()
	if g := v.codes[code]; g != nil {
		return g.ask.Challenge
	}
	return "" // no hash is ever empty, so nothing fits an unknown code
}
