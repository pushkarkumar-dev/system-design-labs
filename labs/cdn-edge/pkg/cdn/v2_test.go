package cdn

import (
	"testing"
	"time"
)

// A city gets a page that has waited in the region for 50 seconds. Then it has
// 10 seconds left, and not 60 again.
func TestTheTimeInTheRegionCounts(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		site.cacheControl = "max-age=60"
		net := NewTiered(site, 2, mega)
		visit(net.Cities[0], "/")
		site.set("new", false)
		time.Sleep(49 * time.Second)

		v := visit(net.Cities[1], "/")
		if v.cache != "MISS, HIT" || v.header.Get("Age") != "50" {
			t.Errorf("from the region: %s, age %s", v.cache, v.header.Get("Age"))
		}
		time.Sleep(10 * time.Second)
		if v := visit(net.Cities[1], "/"); v.body != "new" {
			t.Errorf("the page is 60 seconds old and still there: %+v", v)
		}
	})
}

// While a purge is on its way from machine to machine, somebody visits each city
// as soon as it is empty. That must not bring the old edition back.
func TestThePurgeStartsAtTheRegion(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		net := NewTiered(site, 3, mega)
		crowd(net.Cities, 1, "/")
		site.set("new", false)
		for _, city := range net.Cities {
			city.Version = &busy{city.Version, city}
		}
		net.Purge("/")
		for i, v := range crowd(net.Cities, 1, "/") {
			if v.body != "new" {
				t.Errorf("city %d: %+v", i, v)
			}
		}
	})
}

// busy is a city with a visitor right after the purge.
type busy struct {
	Version
	city *Edge
}

func (b *busy) Purge(url string) {
	b.Version.Purge(url)
	visit(b.city, url)
}

func TestAPurgeReachesTheRegionAndAllCities(t *testing.T) {
	bubble(t, func(t *testing.T) {
		site := newWebsite()
		net := NewTiered(site, 3, mega)
		crowd(net.Cities, 1, "/")
		site.set("new", false)
		net.Purge("/")
		for i, v := range crowd(net.Cities, 1, "/") {
			if v.body != "new" {
				t.Errorf("city %d: %+v", i, v)
			}
		}
	})
}
