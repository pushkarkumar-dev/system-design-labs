/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs). */
const P = 'pkg/oauth/';
export const CODE = {
  ask: { file: P + 'app.go', after: 'func (a *App) Start(', lines: ['func (a *App) Start(', 'return Ask{', 'Client:    a.ID,', 'Redirect:  a.Redirect,', 'Resource:  resource,', 'Scope:     scope,', 'State:     a.state,', '}'] },
  'v0-login': { file: P + 'v0.go', after: 'func (v V0) Authorize(', lines: ['func (v V0) Authorize(', 'if err := v.check(ask); err != nil {', 'token := v.accessToken(random(), user, ask)', 'return ask.back("#", "access_token", token), nil', '}'] },
  token: { file: P + 'oauth.go', after: 'func (s *Server) accessToken(', lines: ['return s.sign(Claims{', 'Subject:  user,', 'Client:   ask.Client,', 'Audience: cmp.Or(ask.Resource, s.Issuer),', 'Scope:    ask.Scope,', '})'] },
  'v0-open': { file: P + 'v0.go', after: 'func (a API) Open(', lines: ['func (a API) Open(', 'return open(token, a.Key, a.Now())', '}'] },
  'v1-login': { file: P + 'v1.go', after: 'func (v V1) Authorize(', lines: ['func (v V1) Authorize(', 'code := random()', 'v.codes[code] = &grant{', 'user:  user,', 'ask:   ask,', 'end:   v.Now().Add(codeLife),', '}', 'return ask.back("?", "code", code), nil'] },
  'v1-swap': { file: P + 'v1.go', after: 'func (v V1) Exchange(', lines: ['func (v V1) Exchange(', 'g, err := v.find(swap)', 'if g.used {', 'v.cancelled[g.token] = true', 'return Tokens{}, ErrCodeUsed', '}', 'g.used = true', 'return v.tokens(g), nil'] },
  'v2-ask': { file: P + 'app.go', after: 'func (a *App) Start(', lines: ['func (a *App) Start(', 'a.verifier = random()', 'return Ask{', 'Client:    a.ID,', 'Challenge: hash(a.verifier),', 'Method:    "S256",', '}'] },
  'v2-hash': { file: P + 'oauth.go', after: 'func hash(', lines: ['func hash(', 'sum := sha256.Sum256([]byte(secret))', 'return b64(sum[:])', '}'] },
  'v2-login': { file: P + 'v2.go', after: 'func (v V2) Authorize(', lines: ['func (v V2) Authorize(', 'if ask.Challenge == "" || ask.Method != "S256" {', 'return "", ErrChallenge', '}', 'return v.V1.Authorize(user, ask)', '}'] },
  'v2-swap': { file: P + 'v2.go', after: 'func (v V2) Exchange(', lines: ['func (v V2) Exchange(', 'challenge := v.challengeFor(swap.Code)', 'if !same(hash(swap.Verifier), challenge) {', 'return Tokens{}, ErrVerifier', '}', 'return v.V1.Exchange(swap)', '}'] },
  'v3-allow': { file: P + 'v3.go', after: 'func (a API) Allow(', lines: ['func (a API) Allow(', 'claims, err := a.Open(token)', 'if claims.Audience != a.Name {', 'return Claims{}, ErrAudience', '}', 'if !claims.Allows(need) {', 'return Claims{}, ErrNotAllowed', '}', 'return claims, nil'] },
  address: { file: P + 'oauth.go', after: 'func (c Client) returnsTo(', lines: ['func (c Client) returnsTo(', 'for _, known := range c.Redirects {', 'if address == known {', 'return true', '}', 'return false'] },
};
export const PIECES = [
  [['ask', 'What the app asks for'], ['v0-login', 'Alice has said yes'], ['token', 'What stands in the token'], ['v0-open', 'The photo API opens']],
  [['v1-login', 'A code, and a note about it'], ['v1-swap', 'Swap the code for a token'], ['v0-open', 'The photo API opens'], ['ask', 'What the app asks for']],
  [['v2-ask', 'A secret for every login'], ['v2-hash', 'There is no way back'], ['v2-login', 'No login without a hash'], ['v2-swap', 'Show me the secret'], ['v0-open', 'The photo API opens']],
  [['v3-allow', 'For me, and allowed?'], ['token', 'What stands in the token'], ['address', 'Where may the answer go?'], ['v2-swap', 'Show me the secret']],
];
