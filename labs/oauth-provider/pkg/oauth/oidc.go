package oauth

// OpenID Connect (OIDC) answers a second question. An access token tells an API what an app may
// do. It is a key, and a key doesn't tell the app who is sitting in front of it. For that the
// app gets a second token, made for the app itself: the ID token.

// aboutTheUser are the scopes that belong to the login server.
var aboutTheUser = []string{"openid", "email", "profile"}

// idToken tells the app who has logged in, and only what Alice's scopes allow.
func (s *Server) idToken(user string, ask Ask) string {
	about := s.about(user, ask.Scope)
	return s.sign(Claims{
		ID:       random(),
		Subject:  user,
		Audience: ask.Client,
		Nonce:    ask.Nonce,
		Email:    about.Email,
		Name:     about.Name,
	})
}

type UserInfo struct {
	Subject string `json:"sub"`
	Email   string `json:"email,omitempty"`
	Name    string `json:"name,omitempty"`
}

// Userinfo is an API too, and the login server is its owner. So it checks a token like the
// photo API does in v3. It also knows which tokens were cancelled. Other APIs never hear of it.
func (s *Server) Userinfo(token string) (UserInfo, error) {
	self := API{Name: s.Issuer, Key: s.PublicKey(), Now: s.Now}
	claims, err := self.Allow(token, "openid")
	if err != nil {
		return UserInfo{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cancelled[claims.ID] {
		return UserInfo{}, ErrCancelled
	}
	return s.about(claims.Subject, claims.Scope), nil
}

func (s *Server) about(user, scope string) UserInfo {
	u := s.users[user]
	info := UserInfo{Subject: user}
	if hasWord(scope, "email") {
		info.Email = u.Email
	}
	if hasWord(scope, "profile") {
		info.Name = u.Name
	}
	return info
}

// Discovery is the page where a library reads everything else about the login server, so that
// its address is the only thing that you have to configure.
type Discovery struct {
	Issuer        string   `json:"issuer"`
	Authorize     string   `json:"authorization_endpoint"`
	Token         string   `json:"token_endpoint"`
	Userinfo      string   `json:"userinfo_endpoint"`
	Keys          string   `json:"jwks_uri"`
	ResponseTypes []string `json:"response_types_supported"`
	GrantTypes    []string `json:"grant_types_supported"`
	SubjectTypes  []string `json:"subject_types_supported"`
	SignedWith    []string `json:"id_token_signing_alg_values_supported"`
	Scopes        []string `json:"scopes_supported"`
	ClientAuth    []string `json:"token_endpoint_auth_methods_supported"`
	PKCE          []string `json:"code_challenge_methods_supported"`
}

func (s *Server) Discovery() Discovery {
	return Discovery{
		Issuer:        s.Issuer,
		Authorize:     s.Issuer + "/authorize",
		Token:         s.Issuer + "/token",
		Userinfo:      s.Issuer + "/userinfo",
		Keys:          s.Issuer + "/.well-known/jwks.json",
		ResponseTypes: []string{"code"},
		GrantTypes:    []string{"authorization_code"},
		SubjectTypes:  []string{"public"},
		SignedWith:    []string{"RS256"},
		Scopes:        aboutTheUser,
		ClientAuth:    []string{"client_secret_post", "none"},
		PKCE:          []string{"S256"},
	}
}
