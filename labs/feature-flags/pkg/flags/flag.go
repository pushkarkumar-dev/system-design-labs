package flags

import (
	"errors"
	"fmt"
)

// Flag is one feature that can be switched.
type Flag struct {
	Name  string `json:"name"`
	On    bool   `json:"on"`              // the answer when no rule fits
	Rules []Rule `json:"rules,omitempty"` // the first one that fits decides
	Note  string `json:"note,omitempty"`
}

// Rule switches the flag on or off for some users. It has one condition.
type Rule struct {
	Users   []string `json:"users,omitempty"`   // these users
	Domain  string   `json:"domain,omitempty"`  // everybody with a mail address there
	Percent int      `json:"percent,omitempty"` // everybody with a seat below this number
	On      bool     `json:"on"`
}

// User is the person who asks. Without an ID, it is a visitor whom we do not know.
type User struct {
	ID    string
	Email string
}

// Check finds what cannot be meant.
func (f Flag) Check() error {
	if f.Name == "" {
		return errors.New("the flag has no name")
	}
	for i, rule := range f.Rules {
		conditions := 0
		for _, has := range []bool{len(rule.Users) > 0, rule.Domain != "", rule.Percent != 0} {
			if has {
				conditions++
			}
		}
		if conditions > 1 {
			return fmt.Errorf("rule %d has more than one condition: make two rules", i+1)
		}
		if rule.Percent < 0 || rule.Percent > 100 {
			return fmt.Errorf("rule %d: %d percent", i+1, rule.Percent)
		}
	}
	return nil
}
