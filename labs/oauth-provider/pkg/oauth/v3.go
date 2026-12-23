package oauth

// Allow is what the photo API checks in v3. A good signature only says that our login server
// made the token. Allow asks two more questions: was it made for me, and does it allow this?
//
// The login server is the one from v2.
func (a API) Allow(token, need string) (Claims, error) {
	claims, err := a.Open(token)
	if err != nil {
		return Claims{}, err
	}
	if claims.Audience != a.Name {
		return Claims{}, ErrAudience
	}
	if !claims.Allows(need) {
		return Claims{}, ErrNotAllowed
	}
	return claims, nil
}
