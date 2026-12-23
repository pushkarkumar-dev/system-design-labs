package v3

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func sync(a, b *List) {
	a.Merge(b)
	b.Merge(a)
}

// The JSON is what the Java phone reads and writes, so it must not change.
func TestTheMessageBetweenTwoPhones(t *testing.T) {
	ana := New("ana")
	ana.Add("milk")
	ana.Add("eggs")
	ana.Remove("milk")

	message, err := json.Marshal(ana)
	if err != nil {
		t.Fatal(err)
	}
	if got, want := string(message), `{"phone":"ana","tags":{"ana:2":"eggs"},"seen":{"ana":2}}`; got != want {
		t.Fatalf("the message is %s, want %s", got, want)
	}

	arrived := New("")
	if err := json.Unmarshal(message, arrived); err != nil {
		t.Fatal(err)
	}
	ben := New("ben")
	ben.Merge(arrived)
	if got := ben.Items(); !slices.Equal(got, []string{"eggs"}) {
		t.Fatalf("Ben has %v", got)
	}
}

func TestATagThatIsNotATag(t *testing.T) {
	for _, bad := range []string{`{"tags":{"ana":"milk"}}`, `{"tags":{"ana:x":"milk"}}`, `{"tags":{"ana:":"milk"}}`} {
		if err := json.Unmarshal([]byte(bad), New("")); err == nil {
			t.Errorf("%s was accepted", bad)
		}
	}
}

func TestCheckRefusesWhatCannotBeTrue(t *testing.T) {
	ana := New("ana")
	ana.Add("milk")
	cases := map[string]*List{
		"needs a name":  {},
		"of its own":    {Phone: "ana"},
		"has not seen":  {Phone: "ben", Tags: map[Tag]string{{"ben", 1}: "eggs"}},
		"ben:0":         {Phone: "ben", Tags: map[Tag]string{{"ben", 0}: "eggs"}},
		"is an old cop": {Phone: "ben", Seen: map[string]int{"ana": 2}},
	}
	for want, other := range cases {
		if err := ana.Check(other); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("Check says %v, want something with %q", err, want)
		}
	}
	ben := New("ben")
	sync(ana, ben)
	if err := ana.Check(ben); err != nil {
		t.Errorf("Check refuses a good copy: %v", err)
	}
}

// Without a new name the bread of Ana's restored phone has the tag that the
// eggs had, and Ben never sees it. (versions_test.go shows that.)
func TestARestoredPhoneWithANewName(t *testing.T) {
	ana, ben := New("ana"), New("ben")
	ana.Add("milk")
	backup := ana.Copy()
	ana.Add("eggs")
	sync(ana, ben)

	ana = backup
	if err := ana.Check(ben); err == nil {
		t.Fatal("Ben has seen two adds of Ana and she knows only one, but Check does not notice")
	}
	ana.Phone = "ana again"
	ana.Add("bread")
	sync(ana, ben)
	for _, phone := range []*List{ana, ben} {
		if got := phone.Items(); !slices.Equal(got, []string{"bread", "eggs", "milk"}) {
			t.Errorf("%s has %v", phone.Phone, got)
		}
	}
}

// Check compares two numbers, and Ana's own number only looks too low until she
// has added something. After that nobody can tell. So the new name has to come
// with the restore, and not when somebody notices.
func TestCheckIsTooLateAfterTheNextAdd(t *testing.T) {
	ana, ben := New("ana"), New("ben")
	backup := ana.Copy()
	ana.Add("eggs")
	sync(ana, ben)

	ana = backup
	ana.Add("bread") // ana 1 again, and for Ben that is the eggs
	if err := ana.Check(ben); err != nil {
		t.Fatalf("Check has become better than its comment says: %v", err)
	}
	sync(ana, ben)
	if got := ben.Items(); !slices.Equal(got, []string{"eggs"}) {
		t.Errorf("Ben has %v, and we thought that he never sees the bread", got)
	}
}

// Adding something that is on the list already must not pile up tags.
func TestAddingTheSameThingTwice(t *testing.T) {
	ana, ben := New("ana"), New("ben")
	for range 10 {
		ana.Add("milk")
		sync(ana, ben)
		ben.Add("milk")
		sync(ana, ben)
	}
	if len(ana.Tags) != 1 || len(ben.Tags) != 1 {
		t.Errorf("one item has %d and %d tags", len(ana.Tags), len(ben.Tags))
	}
}
