package flags

import (
	"crypto/sha256"
	"encoding/binary"
	"slices"
	"strings"
)

// For is version 1: the rules decide who gets the feature, and the first one
// that fits wins.
//
// Now a new checkout can start with ten percent of the users. But when it is
// broken, and somebody switches it off, some apps show it for 30 seconds more.
func For(flag Flag, user User) bool {
	for _, rule := range flag.Rules {
		if rule.fits(flag.Name, user) {
			return rule.On
		}
	}
	return flag.On
}

func (r Rule) fits(flag string, user User) bool {
	switch {
	case len(r.Users) > 0:
		return slices.Contains(r.Users, user.ID)
	case r.Domain != "":
		return domain(user.Email) == strings.ToLower(r.Domain)
	case user.ID == "":
		return false // all unknown visitors have one seat: all in, or all out
	default:
		return Seat(user.ID, flag) < r.Percent
	}
}

// Seat is the place of a user in the line for one flag, from 0 to 99. Nobody
// stores it: every app works it out from the names, and gets the same number.
//
// The name of the flag belongs to it. Without it, the same people would be
// the first for every new feature.
func Seat(user, flag string) int {
	sum := sha256.Sum256([]byte(user + ":" + flag))
	number := binary.BigEndian.Uint64(sum[:8])
	return int(number % 100)
}

// domain is what comes after the @. Comparing only the end would let in
// ana@not-example.com for example.com.
func domain(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 0 {
		return ""
	}
	return strings.ToLower(email[at+1:])
}
