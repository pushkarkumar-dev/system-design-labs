package jwt

import "maps"

// The thief of this lab. He has an honest token of his own, and everything that is public.
// He only ever meets the verifiers in this folder.

// Reword changes claims and keeps the old signature.
func Reword(token string, change Claims) (string, error) {
	t, err := open(token)
	if err != nil {
		return "", err
	}
	maps.Copy(t.claims, change)
	text, err := write(t.header, t.claims)
	return text + "." + b64.EncodeToString(t.sig), err
}

// ForgeHS256 changes claims and signs with a key that the thief has. In v0 that is the secret of
// a service he broke into. In v1 it is the text of the public key.
func ForgeHS256(token string, change Claims, key []byte) (string, error) {
	t, err := open(token)
	if err != nil {
		return "", err
	}
	maps.Copy(t.claims, change)
	thief := HS256{secret: key}
	return thief.Sign(t.claims)
}

// ForgeNone changes claims, writes "none" into the header and leaves the signature out.
func ForgeNone(token string, change Claims) (string, error) {
	t, err := open(token)
	if err != nil {
		return "", err
	}
	maps.Copy(t.claims, change)
	text, err := write(Header{Alg: "none"}, t.claims)
	return text + ".", err
}
