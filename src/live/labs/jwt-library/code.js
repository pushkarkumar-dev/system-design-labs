/* Which lines of the lab the page shows. They are read from the Go files when the site is built (src/lib/live/code.mjs). */
export const CODE = {
  'v0-sign': { file: 'pkg/jwt/v0.go', after: 'func (s *HS256) Sign(', lines: ['func (s *HS256) Sign(', 'text, err := write(Header{Alg: "HS256"}, claims)', 'sig := hmacOf(s.secret, text)', 'return text + "." + b64.EncodeToString(sig), nil', '}'] },
  'v0-check': { file: 'pkg/jwt/v0.go', after: 'func (s *HS256) Verify(', lines: ['func (s *HS256) Verify(', 't, err := open(token)', 'if !hmacFits(s.secret, t) {', 'return nil, ErrSignature', '}', 'return inTime(t.claims, s.Now())', '}'] },
  'v0-seal': { file: 'pkg/jwt/jwt.go', after: 'func hmacOf(', lines: ['func hmacOf(', 'mac := hmac.New(sha256.New, secret)', 'mac.Write([]byte(text))', 'return mac.Sum(nil)', '}'] },
  'time': { file: 'pkg/jwt/jwt.go', after: 'func inTime(', lines: ['end, ok := c["exp"].(float64)', 'if !ok {', 'return nil, ErrNoEnd', 'if float64(now.Unix()) >= end {', 'return nil, ErrExpired', 'return c, nil'] },
  'v1-sign': { file: 'pkg/jwt/v1.go', after: 'func (s *RS256Signer) Sign(', lines: ['func (s *RS256Signer) Sign(', 'sum := sha256.Sum256([]byte(text))', 'sig, err := rsa.SignPKCS1v15(nil, s.key, crypto.SHA256, sum[:])', 'return text + "." + b64.EncodeToString(sig), nil', '}'] },
  'v1-check': { file: 'pkg/jwt/v1.go', after: 'func (v *NaiveVerifier) Verify(', lines: ['func (v *NaiveVerifier) Verify(', 'fits := false', 'switch t.header.Alg {', 'case "RS256":', 'fits = rsaFits(ReadPEM(v.key), t)', 'case "HS256":', 'fits = hmacFits(v.key, t)', 'case "none":', 'fits = len(t.sig) == 0', '}', 'if !fits {', 'return nil, ErrSignature'] },
  'v2-check': { file: 'pkg/jwt/v2.go', after: 'func (v *RS256Verifier) Verify(', lines: ['func (v *RS256Verifier) Verify(', 'if t.header.Alg != "RS256" {', 'return nil, ErrAlgorithm', 'if !rsaFits(v.key, t) {', 'return nil, ErrSignature', 'if !t.claims.isFor(v.audience) {', 'return nil, ErrAudience', 'return inTime(t.claims, v.Now())', '}'] },
  'v2-key': { file: 'pkg/jwt/v2.go', after: 'type RS256Verifier struct {', lines: ['type RS256Verifier struct {', 'key      *rsa.PublicKey', 'audience string', '}'] },
  'v3-check': { file: 'pkg/jwt/v3.go', after: 'func (v *KeySetVerifier) Verify(', lines: ['key := v.find(t.header.Kid)', 'if key == nil {', 'return nil, ErrUnknownKey', 'v2 := RS256Verifier{key, v.audience, v.Now}', 'return v2.Verify(token)'] },
  'v3-find': { file: 'pkg/jwt/v3.go', after: 'func (v *KeySetVerifier) find(', lines: ['old := now.Sub(v.fetched) >= v.MaxAge', 'if old || v.keys[kid] == nil {', 'v.refresh(now)', '}', 'return v.keys[kid]'] },
  'v3-ask': { file: 'pkg/jwt/v3.go', after: 'func (v *KeySetVerifier) refresh(', lines: ['if now.Sub(v.asked) < v.MinWait {', 'return', '}', 'v.asked = now', 'list, err := v.fetch()', 'v.keys = list.byName()', 'v.fetched = now'] },
  'v3-list': { file: 'pkg/jwt/issuer.go', after: 'func (i *Issuer) Publish(', lines: ['func (i *Issuer) Publish(', 'i.list[kid] = key'] },
  'v3-new': { file: 'pkg/jwt/issuer.go', after: 'func (i *Issuer) SignWith(', lines: ['func (i *Issuer) SignWith(', 'i.signer = NewRS256Signer(key, kid)'] },
  'v3-old': { file: 'pkg/jwt/issuer.go', after: 'func (i *Issuer) Withdraw(', lines: ['func (i *Issuer) Withdraw(', 'delete(i.list, kid)'] },
};
export const PIECES = [
  [['v0-sign', 'Write a token and seal it'], ['v0-seal', 'The seal: words and secret, mixed'], ['v0-check', 'Check a token'], ['time', 'Is it still valid?']],
  [['v1-sign', 'Seal with the private key'], ['v1-check', 'Check it as the token says'], ['time', 'Is it still valid?']],
  [['v2-check', 'Check it as the shop says'], ['v2-key', 'What the shop knows'], ['v1-sign', 'Seal with the private key']],
  [['v3-check', 'Find the key, then check'], ['v3-find', 'Look for a key by its name'], ['v3-ask', 'Ask for the list, but not too often'], ['v3-list', 'Hang a new key on the list'], ['v3-new', 'Seal with the new key'], ['v3-old', 'Take the old key down']],
];
